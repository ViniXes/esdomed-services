import { NextRequest, NextResponse } from "next/server";
import { gestionaSis } from "@/lib/accesoSis";
import { validarMotivoAnulacion } from "@/lib/usuariosSisDeshabilitados";
import { anularBajaSis, quienLlamaSis } from "@/lib/usuariosSisDeshabilitadosServidor";

// PATCH — anular una baja reportada por error, con motivo. No se borra ni se
// corrige: queda en la tabla marcada como anulada y, si hace falta, se reporta
// otra vez.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const quien = await quienLlamaSis(req);
  if (!quien || !gestionaSis(quien.rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }
  if (cuerpo.anular !== true) return NextResponse.json({ error: "Acción no reconocida." }, { status: 400 });

  const motivo = validarMotivoAnulacion(cuerpo.motivo);
  if (!motivo.ok) return NextResponse.json({ error: motivo.error }, { status: 400 });

  const { id } = await params;
  try {
    const resultado = await anularBajaSis(id, motivo.motivo, quien);
    if (resultado === "no_existe") return NextResponse.json({ error: "Esa baja ya no existe." }, { status: 404 });
    if (resultado === "ya_anulada") return NextResponse.json({ error: "Esa baja ya estaba anulada." }, { status: 409 });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("No se pudo anular la baja de SIS", error);
    return NextResponse.json({ error: "No se pudo anular la baja. Intenta de nuevo." }, { status: 500 });
  }
}
