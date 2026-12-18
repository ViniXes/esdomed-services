import { NextRequest, NextResponse } from "next/server";
import { gestionaUnificaciones } from "@/lib/accesoUnificaciones";
import { quienLlama } from "@/lib/quienLlama";
import { esExpedienteUnificable, normalizarExpediente } from "@/lib/unificacionesExpediente";
import { pacienteDeExpediente } from "@/lib/unificacionesExpedienteServidor";

// GET ?expediente= — de quién es ese expediente, si services lo conoce, para
// comparar los dos antes de reportar. Por API porque `agenda_ce` no puede leer
// los ingresos ni las atenciones de emergencia.
export async function GET(req: NextRequest) {
  const quien = await quienLlama(req, gestionaUnificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const expediente = normalizarExpediente(new URL(req.url).searchParams.get("expediente"));
  if (!esExpedienteUnificable(expediente)) return NextResponse.json({ error: "Expediente inválido." }, { status: 400 });

  try {
    return NextResponse.json(await pacienteDeExpediente(expediente), { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("No se pudo buscar el expediente", error);
    return NextResponse.json({ error: "No se pudo buscar el expediente." }, { status: 500 });
  }
}
