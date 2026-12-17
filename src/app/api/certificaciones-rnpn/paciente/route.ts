import { NextRequest, NextResponse } from "next/server";
import { entregaCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { certificacionesDe } from "@/lib/certificacionesRnpnServidor";
import { quienLlama } from "@/lib/quienLlama";
import { esExpediente, normalizarExpediente } from "@/lib/unificacionesExpediente";
import { pacienteDeExpediente } from "@/lib/unificacionesExpedienteServidor";

// GET ?expediente= — al reportar una entrega: de quién es ese expediente, si
// services lo conoce, y las certificaciones que ya tiene, para no repetirla.
export async function GET(req: NextRequest) {
  const quien = await quienLlama(req, entregaCertificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const expediente = normalizarExpediente(new URL(req.url).searchParams.get("expediente"));
  if (!esExpediente(expediente)) return NextResponse.json({ error: "Expediente inválido." }, { status: 400 });

  try {
    const [paciente, certificaciones] = await Promise.all([pacienteDeExpediente(expediente), certificacionesDe(expediente)]);
    return NextResponse.json({ ...paciente, certificaciones }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("No se pudo buscar el expediente", error);
    return NextResponse.json({ error: "No se pudo buscar el expediente." }, { status: 500 });
  }
}
