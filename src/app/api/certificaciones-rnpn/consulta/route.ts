import { NextRequest, NextResponse } from "next/server";
import { veCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { certificacionesDe } from "@/lib/certificacionesRnpnServidor";
import { quienLlama } from "@/lib/quienLlama";
import { esExpediente, normalizarExpediente } from "@/lib/unificacionesExpediente";

// GET ?expediente= — las certificaciones de un paciente y dónde están, para Buscar paciente.
export async function GET(req: NextRequest) {
  const quien = await quienLlama(req, veCertificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const expediente = normalizarExpediente(new URL(req.url).searchParams.get("expediente"));
  if (!esExpediente(expediente)) return NextResponse.json({ error: "Expediente inválido." }, { status: 400 });

  try {
    return NextResponse.json({ certificaciones: await certificacionesDe(expediente) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("No se pudieron consultar las certificaciones del paciente", error);
    return NextResponse.json({ error: "No se pudieron consultar las certificaciones." }, { status: 500 });
  }
}
