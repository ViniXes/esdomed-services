import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { rechazoAuth, SIN_CACHE } from "@/lib/integraciones/auth";
import { esMarcaEspecial, getHorario } from "@/lib/esdomed/horarios";
import { getAreaTrabajo, planAreaDocId } from "@/lib/areas-trabajo";

// ─────────────────────────────────────────────────────────────────────────────
// API de integración: EDITAR celdas del plan de trabajo desde PULSO.
//
// POST /api/integraciones/administrativo/plan   (header `x-api-key`)
// {
//   mes: "2026-12", area?: "esdomed",
//   usuario: "Nombre de quien edita en PULSO",
//   cambios: [{ codigoMarcacion, nombre, dia, antes, despues }],
//   observaciones?: [{ codigoMarcacion, nombre, antes, despues }]
// }
//
// Solo cambia celdas (código de horario / marca / descanso) y observaciones de
// un plan YA creado; crear el mes, metas, grupos y roster se hacen en Services.
// Cada cambio trae lo que había (`antes`): si la celda ya no tiene ese valor
// (otra persona la cambió), no se guarda nada y responde 409 con los choques.
// Sella actualizadoEn/Por, así el editor de Services avisa si alguien guardó
// mientras editaba. Como en el editor, una celda editada a mano prevalece sobre
// los registros de permisos/vacaciones (no se re-aplican).
// ─────────────────────────────────────────────────────────────────────────────

const MES_RE = /^\d{4}-\d{2}$/;
const MAX_CAMBIOS = 1000;

type Cambio = { codigoMarcacion?: unknown; nombre?: unknown; dia?: unknown; antes?: unknown; despues?: unknown };

const s = (v: unknown) => (typeof v === "string" ? v : "");
const celda = (v: unknown) => s(v).trim().toUpperCase();

function valorValido(v: string): boolean {
  return v === "" || Boolean(getHorario(v)) || esMarcaEspecial(v);
}

export async function POST(req: NextRequest) {
  const rechazo = rechazoAuth(req);
  if (rechazo) return rechazo;

  let body: Record<string, unknown> = {};
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }
  const mes = s(body.mes);
  const area = getAreaTrabajo(s(body.area) || "esdomed");
  const usuario = s(body.usuario).trim().slice(0, 120);
  const cambios = (Array.isArray(body.cambios) ? body.cambios : []) as Cambio[];
  const obs = (Array.isArray(body.observaciones) ? body.observaciones : []) as Cambio[];

  if (!MES_RE.test(mes) || !area) {
    return NextResponse.json({ error: "Mes o área inválidos" }, { status: 400, headers: SIN_CACHE });
  }
  if (!usuario) return NextResponse.json({ error: "Falta `usuario`" }, { status: 400, headers: SIN_CACHE });
  if (!cambios.length && !obs.length) {
    return NextResponse.json({ error: "No hay cambios" }, { status: 400, headers: SIN_CACHE });
  }
  if (cambios.length + obs.length > MAX_CAMBIOS) {
    return NextResponse.json({ error: `Máximo ${MAX_CAMBIOS} cambios por guardado` }, { status: 400, headers: SIN_CACHE });
  }
  const [anio, mesNum] = mes.split("-").map(Number);
  const diasMes = new Date(anio, mesNum, 0).getDate();

  for (const c of cambios) {
    const dia = Number(c.dia);
    if (!Number.isInteger(dia) || dia < 1 || dia > diasMes) {
      return NextResponse.json({ error: `Día inválido: ${String(c.dia)}` }, { status: 400, headers: SIN_CACHE });
    }
    if (!valorValido(celda(c.despues))) {
      return NextResponse.json({ error: `Código no existe en el catálogo: ${celda(c.despues)}` }, { status: 400, headers: SIN_CACHE });
    }
  }

  const ref =
    area.id === "esdomed"
      ? adminDb.collection("planes_trabajo").doc(mes)
      : adminDb.collection("planes_trabajo_areas").doc(planAreaDocId(area.id, mes));

  try {
    const resultado = await adminDb.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return { status: 404 as const, error: "Ese mes todavía no tiene plan. Créalo en ESDOMED services." };
      const data = snap.data() ?? {};
      const filas = (Array.isArray(data.filas) ? data.filas : []).map((f: Record<string, unknown>) => ({
        ...f,
        asignaciones: [...(Array.isArray(f.asignaciones) ? f.asignaciones : [])],
      })) as Record<string, unknown>[];

      const buscar = (c: Cambio) => {
        const cod = s(c.codigoMarcacion).trim().toUpperCase();
        const nom = s(c.nombre).trim();
        return filas.findIndex((f) =>
          cod ? s(f.codigoMarcacion).trim().toUpperCase() === cod : s(f.nombre).trim() === nom,
        );
      };

      const choques: { nombre: string; dia: number | null; ahora: string }[] = [];
      for (const c of cambios) {
        const i = buscar(c);
        if (i === -1) {
          choques.push({ nombre: s(c.nombre), dia: Number(c.dia), ahora: "(ya no está en el plan)" });
          continue;
        }
        const asig = filas[i].asignaciones as unknown[];
        const actual = celda(asig[Number(c.dia) - 1]);
        if (actual !== celda(c.antes)) {
          choques.push({ nombre: s(filas[i].nombre), dia: Number(c.dia), ahora: actual || "descanso" });
          continue;
        }
        while (asig.length < diasMes) asig.push("");
        asig[Number(c.dia) - 1] = celda(c.despues);
      }
      for (const o of obs) {
        const i = buscar(o);
        if (i === -1) {
          choques.push({ nombre: s(o.nombre), dia: null, ahora: "(ya no está en el plan)" });
          continue;
        }
        if (s(filas[i].observaciones).trim() !== s(o.antes).trim()) {
          choques.push({ nombre: s(filas[i].nombre), dia: null, ahora: s(filas[i].observaciones) || "(vacío)" });
          continue;
        }
        filas[i].observaciones = s(o.despues).trim().slice(0, 500);
      }
      if (choques.length) return { status: 409 as const, choques };

      const ahora = new Date();
      tx.update(ref, {
        filas,
        actualizadoEn: ahora,
        actualizadoPorId: "pulso",
        actualizadoPorNombre: `${usuario} (desde PULSO)`,
      });
      return { status: 200 as const, actualizadoEn: ahora.toISOString() };
    });

    if (resultado.status === 404) {
      return NextResponse.json({ error: resultado.error }, { status: 404, headers: SIN_CACHE });
    }
    if (resultado.status === 409) {
      return NextResponse.json(
        { error: "Otra persona cambió esas celdas mientras editabas", choques: resultado.choques },
        { status: 409, headers: SIN_CACHE },
      );
    }
    return NextResponse.json({ ok: true, actualizadoEn: resultado.actualizadoEn }, { headers: SIN_CACHE });
  } catch (e) {
    console.error("[integraciones/administrativo/plan]", e);
    return NextResponse.json({ error: "No se pudo guardar el plan" }, { status: 500, headers: SIN_CACHE });
  }
}
