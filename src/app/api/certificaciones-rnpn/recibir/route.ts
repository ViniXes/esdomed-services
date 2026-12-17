import { NextRequest, NextResponse } from "next/server";
import { recibeCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { recibirCertificaciones } from "@/lib/certificacionesRnpnServidor";
import { quienLlama } from "@/lib/quienLlama";

const MAX_A_LA_VEZ = 100;

// POST { ids } — ESDOMED confirma que recibió y archivó una o varias.
export async function POST(req: NextRequest) {
  const quien = await quienLlama(req, recibeCertificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const cuerpo = await req.json().catch(() => null) as { ids?: unknown } | null;
  const ids = [...new Set(Array.isArray(cuerpo?.ids) ? cuerpo.ids : [])];
  const validos = ids.filter((id): id is string => typeof id === "string" && /^[\w-]{1,64}$/.test(id));
  if (validos.length === 0 || validos.length !== ids.length || ids.length > MAX_A_LA_VEZ) {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  try {
    const archivadas = await recibirCertificaciones(validos, quien);
    if (archivadas === 0) {
      return NextResponse.json({ error: "Ya no están por confirmar: otra persona las atendió. Actualiza la lista." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, archivadas });
  } catch (error) {
    console.error("No se pudo confirmar el recibido de certificaciones RNPN", error);
    return NextResponse.json({ error: "No se pudo guardar. Intenta de nuevo." }, { status: 500 });
  }
}
