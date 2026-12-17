import { NextRequest, NextResponse } from "next/server";
import { gestionaUnificaciones } from "@/lib/accesoUnificaciones";
import { quienLlama } from "@/lib/quienLlama";
import { validarMotivoAnulacion } from "@/lib/usuariosSisDeshabilitados";
import { anularUnificacion } from "@/lib/unificacionesExpedienteServidor";

const FALLOS = {
  no_existe: { error: "Esa unificación ya no existe.", status: 404 },
  ya_anulada: { error: "Esa unificación ya estaba anulada.", status: 409 },
  sin_permiso: { error: "Solo la anula quien la reportó, el asistente o el administrador.", status: 403 },
} as const;

// PATCH { anular: true, motivo } — anular una unificación reportada por error.
// No se borra ni se corrige: queda marcada y, si hace falta, se reporta otra vez.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const quien = await quienLlama(req, gestionaUnificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (cuerpo?.anular !== true) return NextResponse.json({ error: "Acción no reconocida." }, { status: 400 });

  const motivo = validarMotivoAnulacion(cuerpo.motivo);
  if (!motivo.ok) return NextResponse.json({ error: motivo.error }, { status: 400 });

  const { id } = await params;
  try {
    const resultado = await anularUnificacion(id, motivo.motivo, quien);
    if (resultado === "anulada") return NextResponse.json({ ok: true });
    const fallo = FALLOS[resultado];
    return NextResponse.json({ error: fallo.error }, { status: fallo.status });
  } catch (error) {
    console.error("No se pudo anular la unificación", error);
    return NextResponse.json({ error: "No se pudo anular la unificación. Intenta de nuevo." }, { status: 500 });
  }
}
