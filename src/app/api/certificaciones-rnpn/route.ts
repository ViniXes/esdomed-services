import { NextRequest, NextResponse } from "next/server";
import { entregaCertificaciones, recibeCertificaciones, veCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { validarEntrega } from "@/lib/certificacionesRnpn";
import { crearEntrega, leerPendientes, leerRegistro } from "@/lib/certificacionesRnpnServidor";
import { quienLlama } from "@/lib/quienLlama";
import { hoyElSalvador } from "@/lib/sisFormato";
import { validarRango } from "@/lib/unificacionesExpediente";

// Certificaciones del RNPN: Trabajo Social reporta la entrega y ESDOMED la confirma.

// Son datos de pacientes: que nada entre el servidor y el navegador los guarde.
const SIN_CACHE = { headers: { "Cache-Control": "private, no-store" } };

// GET ?vista=pendientes — las que esperan algo de alguna de las dos áreas.
// GET ?desde=&hasta=   — el registro de esas fechas de entrega (sin fechas, todo).
export async function GET(req: NextRequest) {
  const quien = await quienLlama(req, veCertificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const rango = validarRango(searchParams.get("desde"), searchParams.get("hasta"));
  if (!rango) return NextResponse.json({ error: "Revisa las fechas." }, { status: 400 });

  try {
    if (searchParams.get("vista") === "pendientes") return NextResponse.json({ certificaciones: await leerPendientes() }, SIN_CACHE);
    return NextResponse.json({ ...rango, certificaciones: await leerRegistro(rango, recibeCertificaciones(quien.rol)) }, SIN_CACHE);
  } catch (error) {
    console.error("No se pudieron leer las certificaciones RNPN", error);
    return NextResponse.json({ error: "No se pudo cargar la lista. Intenta de nuevo." }, { status: 500 });
  }
}

// POST { fechaEntrega, certificaciones: [...] } — Trabajo Social reporta lo que entregó.
export async function POST(req: NextRequest) {
  const quien = await quienLlama(req, entregaCertificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const valida = validarEntrega(cuerpo ?? {}, hoyElSalvador());
  if (!valida.ok) return NextResponse.json({ error: valida.error, paso: valida.paso, indice: valida.indice }, { status: 400 });

  try {
    return NextResponse.json({ ok: true, ids: await crearEntrega(valida.certificaciones, valida.fechaEntrega, quien) });
  } catch (error) {
    console.error("No se pudo guardar la entrega de certificaciones RNPN", error);
    return NextResponse.json({ error: "No se pudo guardar la entrega. Intenta de nuevo." }, { status: 500 });
  }
}
