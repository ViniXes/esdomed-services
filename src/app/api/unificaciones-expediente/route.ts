import { NextRequest, NextResponse } from "next/server";
import { gestionaUnificaciones, veUnificaciones } from "@/lib/accesoUnificaciones";
import { quienLlama } from "@/lib/quienLlama";
import { hoyElSalvador } from "@/lib/sisFormato";
import { validarRango, validarUnificacion } from "@/lib/unificacionesExpediente";
import { UnificacionEnConflicto, crearUnificacion, leerUnificaciones } from "@/lib/unificacionesExpedienteServidor";

// Unificación de expedientes. La reportan y la consultan ESDOMED, el admin y las
// digitadoras de Consulta Externa; DIMES solo la consulta.

// Son datos de pacientes: que nada entre el servidor y el navegador los guarde.
const SIN_CACHE = { headers: { "Cache-Control": "private, no-store" } };

// GET ?desde=&hasta= — el listado de esas fechas de unificación (sin fechas, todo).
export async function GET(req: NextRequest) {
  const quien = await quienLlama(req, veUnificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const rango = validarRango(searchParams.get("desde"), searchParams.get("hasta"));
  if (!rango) return NextResponse.json({ error: "Revisa las fechas." }, { status: 400 });

  try {
    return NextResponse.json({ ...rango, unificaciones: await leerUnificaciones(rango, quien) }, SIN_CACHE);
  } catch (error) {
    console.error("No se pudo leer el listado de unificaciones", error);
    return NextResponse.json({ error: "No se pudo cargar el listado. Intenta de nuevo." }, { status: 500 });
  }
}

// POST — reportar una unificación. Quién la reporta y cuándo los pone el servidor.
export async function POST(req: NextRequest) {
  const quien = await quienLlama(req, gestionaUnificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const valida = validarUnificacion(cuerpo ?? {}, hoyElSalvador());
  if (!valida.ok) return NextResponse.json({ error: valida.error, paso: valida.paso }, { status: 400 });

  try {
    const id = await crearUnificacion(valida.datos, quien);
    return NextResponse.json({ ok: true, id });
  } catch (error) {
    if (error instanceof UnificacionEnConflicto) return NextResponse.json({ error: error.message, paso: 1 }, { status: 409 });
    console.error("No se pudo guardar la unificación", error);
    return NextResponse.json({ error: "No se pudo guardar la unificación. Intenta de nuevo." }, { status: 500 });
  }
}
