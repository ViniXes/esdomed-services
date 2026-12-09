import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { rechazoAuth, SIN_CACHE } from "@/lib/integraciones/auth";
import { HORARIOS, MARCAS_ESPECIALES, totalHorasFila } from "@/lib/esdomed/horarios";
import { AREAS_TRABAJO, getAreaTrabajo, planAreaDocId } from "@/lib/areas-trabajo";
import { CATEGORIAS_TRAMITE, ESTADO_TRAMITE_LABEL } from "@/lib/tramitesPersonal";
import type { CategoriaTramitePersonal, EstadoTramitePersonal } from "@/types";

// ─────────────────────────────────────────────────────────────────────────────
// API de integración: lo ADMINISTRATIVO de ESDOMED, solo lectura (para PULSO).
//
// Autenticación máquina-a-máquina: header `x-api-key` (ver lib/integraciones/auth),
// la misma INTEGRACIONES_API_KEY que usan los tableros.
//
// Uso:
//   GET /api/integraciones/administrativo?mes=2026-12
//   GET /api/integraciones/administrativo?mes=2026-12&area=terapia-respiratoria
//
// Devuelve, del mes pedido:
//   - plan:       plan de trabajo (filas por persona, código de horario por día).
//   - horarios:   catálogo de códigos y marcas especiales para interpretar el plan.
//   - vacaciones: programación anual filtrada al mes (solo ESDOMED).
//   - tramites:   trámites de personal creados o que caen en el mes (solo ESDOMED).
//   - marcacion:  resumen del reporte de inconsistencias de marcación (solo ESDOMED).
// No incluye adjuntos, diagnósticos ni datos personales más allá de nombre y código.
// ─────────────────────────────────────────────────────────────────────────────

const MES_RE = /^\d{4}-\d{2}$/;
const TZ_OFFSET = "-06:00"; // America/El_Salvador, sin horario de verano

function iso(v: unknown): string | null {
  if (!v) return null;
  if (v instanceof Timestamp) return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object" && v !== null && "toDate" in v && typeof (v as { toDate: unknown }).toDate === "function") {
    return (v as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof v === "string") return v;
  return null;
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

export async function GET(req: NextRequest) {
  const rechazo = rechazoAuth(req);
  if (rechazo) return rechazo;

  const { searchParams } = new URL(req.url);
  const mes = searchParams.get("mes") ?? "";
  const areaId = searchParams.get("area") || "esdomed";
  if (!MES_RE.test(mes)) {
    return NextResponse.json({ error: "Parámetro `mes` inválido — formato YYYY-MM" }, { status: 400, headers: SIN_CACHE });
  }
  const area = getAreaTrabajo(areaId);
  if (!area) {
    return NextResponse.json({ error: `Área desconocida: ${areaId}` }, { status: 400, headers: SIN_CACHE });
  }
  const esEsdomed = area.id === "esdomed";
  const [anio, mesNum] = mes.split("-").map(Number);
  const diasMes = new Date(anio, mesNum, 0).getDate();
  const inicio = Timestamp.fromDate(new Date(`${mes}-01T00:00:00${TZ_OFFSET}`));
  const sig = mesNum === 12 ? `${anio + 1}-01` : `${anio}-${String(mesNum + 1).padStart(2, "0")}`;
  const fin = Timestamp.fromDate(new Date(`${sig}-01T00:00:00${TZ_OFFSET}`));

  try {
    const planRef = esEsdomed
      ? adminDb.collection("planes_trabajo").doc(mes)
      : adminDb.collection("planes_trabajo_areas").doc(planAreaDocId(area.id, mes));

    const [planSnap, vacSnap, tramCreados, tramFecha, marcSnap] = await Promise.all([
      planRef.get(),
      esEsdomed ? adminDb.collection("vacaciones_programadas").doc(String(anio)).get() : null,
      esEsdomed
        ? adminDb.collection("tramites_personal").where("creadoEn", ">=", inicio).where("creadoEn", "<", fin).limit(500).get()
        : null,
      esEsdomed
        ? adminDb.collection("tramites_personal").where("fechaInicio", ">=", inicio).where("fechaInicio", "<", fin).limit(500).get()
        : null,
      esEsdomed ? adminDb.collection("inconsistencias_marcacion").doc(mes).get() : null,
    ]);

    // ── Plan de trabajo ──
    let plan = null;
    if (planSnap.exists) {
      const p = planSnap.data() ?? {};
      const filas = Array.isArray(p.filas) ? p.filas : [];
      plan = {
        periodo: mes,
        numeroHoras: str(p.numeroHoras) || null,
        metaHorasAdmin: num(p.metaHorasAdmin),
        metaHorasOperativas: num(p.metaHorasOperativas),
        actualizadoEn: iso(p.actualizadoEn) ?? iso(p.creadoEn),
        actualizadoPorNombre: str(p.actualizadoPorNombre) || str(p.creadoPorNombre) || null,
        filas: filas.map((f: Record<string, unknown>) => {
          const asig = (Array.isArray(f.asignaciones) ? f.asignaciones : []).map((c) => (typeof c === "string" ? c : ""));
          while (asig.length < diasMes) asig.push("");
          const permisos = Array.isArray(f.permisos) ? f.permisos : [];
          return {
            codigoMarcacion: str(f.codigoMarcacion),
            nombre: str(f.nombre),
            puesto: str(f.puesto),
            grupo: str(f.grupo) || null,
            tipoJornada: str(f.tipoJornada) || null,
            orden: num(f.orden),
            asignaciones: asig.slice(0, diasMes),
            totalHoras: totalHorasFila(asig.slice(0, diasMes)),
            observaciones: str(f.observaciones) || null,
            permisos: permisos.map((x: Record<string, unknown>) => ({
              dia: num(x.dia),
              horas: num(x.horas),
              parcial: x.parcial === true,
            })),
          };
        }),
      };
    }

    // ── Vacaciones programadas del mes ──
    const vacaciones = vacSnap?.exists
      ? ((vacSnap.data()?.asignaciones ?? []) as Record<string, unknown>[])
          .filter((v) => v.mes === mesNum)
          .map((v) => ({ nombre: str(v.nombre), codigoMarcacion: str(v.codigoMarcacion), quincena: num(v.quincena) }))
      : [];

    // ── Trámites de personal ──
    const tramMap = new Map<string, Record<string, unknown>>();
    for (const snap of [tramCreados, tramFecha]) {
      snap?.docs.forEach((d) => tramMap.set(d.id, { id: d.id, ...d.data() }));
    }
    const tramites = [...tramMap.values()]
      .map((t) => {
        const categoria = str(t.categoria) as CategoriaTramitePersonal;
        const estado = str(t.estado) as EstadoTramitePersonal;
        return {
          id: str(t.id),
          categoria,
          categoriaLabel: CATEGORIAS_TRAMITE[categoria] ?? categoria,
          empleadoNombre: str(t.empleadoNombre),
          estado,
          estadoLabel: ESTADO_TRAMITE_LABEL[estado] ?? estado,
          fechaInicio: iso(t.fechaInicio),
          fechaFin: iso(t.fechaFin),
          horas: num(t.horas),
          tipoSolicitud: str(t.tipoSolicitud) || null,
          creadoEn: iso(t.creadoEn),
          revisadoPorNombre: str(t.revisadoPorNombre) || null,
          revisadoEn: iso(t.revisadoEn),
        };
      })
      .sort((a, b) => (b.creadoEn ?? "").localeCompare(a.creadoEn ?? ""));

    // ── Inconsistencias de marcación (resumen) ──
    let marcacion = null;
    if (marcSnap?.exists) {
      const m = marcSnap.data() ?? {};
      const empleados = Array.isArray(m.empleados) ? m.empleados : [];
      marcacion = {
        totalGeneral: num(m.totalGeneral),
        cargadoEn: iso(m.cargadoEn),
        publicado: Boolean(m.publicacion),
        empleados: empleados
          .map((e: Record<string, unknown>) => ({
            codigoMarcacion: str(e.codigoMarcacion),
            nombre: str(e.nombre),
            total: num(e.total),
            dias: Array.isArray(e.dias) ? e.dias.length : 0,
            minutos: Array.isArray(e.dias)
              ? (e.dias as Record<string, unknown>[]).reduce((acc, d) => acc + (num(d.minutos) ?? 0), 0)
              : 0,
          }))
          .sort((a: { total: number | null }, b: { total: number | null }) => (b.total ?? 0) - (a.total ?? 0)),
      };
    }

    return NextResponse.json(
      {
        ok: true,
        mes,
        diasMes,
        area: { id: area.id, nombre: area.nombre },
        areas: AREAS_TRABAJO.map((a) => ({ id: a.id, nombre: a.nombre, corto: a.corto })),
        plan,
        horarios: HORARIOS,
        marcas: MARCAS_ESPECIALES,
        vacaciones,
        tramites,
        marcacion,
      },
      { headers: SIN_CACHE },
    );
  } catch (e) {
    console.error("[integraciones/administrativo]", e);
    return NextResponse.json({ error: "No se pudo leer la información administrativa" }, { status: 500, headers: SIN_CACHE });
  }
}
