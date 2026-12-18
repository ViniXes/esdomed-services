import { NextRequest, NextResponse } from "next/server";
import { consultaUnificacion } from "@/lib/accesoUnificaciones";
import { quienLlama } from "@/lib/quienLlama";
import { esExpedienteUnificable, normalizarExpediente } from "@/lib/unificacionesExpediente";
import { unificacionesDe } from "@/lib/unificacionesExpedienteServidor";

/** Más que los ingresados del hospital: un reporte completo cabe de una vez. */
const MAX_EXPEDIENTES = 2000;

// POST { expedientes: string[] } — las unificaciones vigentes de esos
// expedientes: los dos números y la fecha. Con esto Buscar paciente avisa y la
// importación de ingresados no duplica al paciente. Es una lectura; va por POST
// porque la importación puede preguntar por muchos a la vez.
export async function POST(req: NextRequest) {
  const quien = await quienLlama(req, consultaUnificacion);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let cuerpo: { expedientes?: unknown };
  try {
    cuerpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (!Array.isArray(cuerpo?.expedientes) || cuerpo.expedientes.length > MAX_EXPEDIENTES) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  const expedientes = cuerpo.expedientes.map((e) => normalizarExpediente(e)).filter(esExpedienteUnificable);

  try {
    return NextResponse.json(
      { unificaciones: await unificacionesDe(expedientes) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("No se pudieron consultar las unificaciones", error);
    return NextResponse.json({ error: "No se pudieron consultar las unificaciones." }, { status: 500 });
  }
}
