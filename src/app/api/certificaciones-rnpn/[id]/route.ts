import { NextRequest, NextResponse } from "next/server";
import { entregaCertificaciones, recibeCertificaciones, veCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { validarComentario, validarEntrega } from "@/lib/certificacionesRnpn";
import {
  anularCertificacion, comentarCertificacion, corregirCertificacion, leerCertificacion, marcarNoRecibida, type ResultadoCambio,
} from "@/lib/certificacionesRnpnServidor";
import { quienLlama } from "@/lib/quienLlama";
import { hoyElSalvador } from "@/lib/sisFormato";
import { validarMotivoAnulacion } from "@/lib/usuariosSisDeshabilitados";

type Ctx = { params: Promise<{ id: string }> };

const PERMISO = { no_recibida: recibeCertificaciones, anular: veCertificaciones, corregir: entregaCertificaciones, comentar: recibeCertificaciones } as const;
type Accion = keyof typeof PERMISO;

// GET — una certificación, para corregirla o volver a entregarla.
export async function GET(req: NextRequest, { params }: Ctx) {
  const quien = await quienLlama(req, entregaCertificaciones);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  try {
    const certificacion = await leerCertificacion((await params).id);
    if (!certificacion) return NextResponse.json({ error: "Esa certificación ya no existe." }, { status: 404 });
    return NextResponse.json({ certificacion }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("No se pudo leer la certificación RNPN", error);
    return NextResponse.json({ error: "No se pudo cargar la certificación. Intenta de nuevo." }, { status: 500 });
  }
}

// PATCH { accion: "no_recibida", motivo }                — ESDOMED: el papel no llegó o trae un error.
// PATCH { accion: "anular", motivo }                     — se reportó por error.
// PATCH { accion: "comentar", texto }                    — ESDOMED anota en la bitácora de una archivada.
// PATCH { accion: "corregir", fechaEntrega, certificacion } — Trabajo Social corrige o vuelve a entregar.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const cuerpo = await req.json().catch(() => null) as Record<string, unknown> | null;
  const accion = cuerpo?.accion as Accion;
  if (!cuerpo || !Object.hasOwn(PERMISO, String(accion))) return NextResponse.json({ error: "Acción no reconocida." }, { status: 400 });

  const quien = await quienLlama(req, PERMISO[accion]);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { id } = await params;

  try {
    let resultado: ResultadoCambio;
    if (accion === "corregir") {
      const valida = validarEntrega({ fechaEntrega: cuerpo.fechaEntrega, certificaciones: [cuerpo.certificacion] }, hoyElSalvador());
      if (!valida.ok) return NextResponse.json({ error: valida.error, paso: valida.paso }, { status: 400 });
      resultado = await corregirCertificacion(id, valida.certificaciones[0], valida.fechaEntrega, quien);
    } else if (accion === "comentar") {
      const comentario = validarComentario(cuerpo.texto);
      if (!comentario.ok) return NextResponse.json({ error: comentario.error }, { status: 400 });
      resultado = await comentarCertificacion(id, comentario.texto, quien);
    } else {
      const motivo = validarMotivoAnulacion(cuerpo.motivo);
      if (!motivo.ok) return NextResponse.json({ error: "Escribe el motivo, con al menos 10 letras." }, { status: 400 });
      resultado = await (accion === "anular" ? anularCertificacion : marcarNoRecibida)(id, motivo.motivo, quien);
    }
    if (resultado === "no_existe") return NextResponse.json({ error: "Esa certificación ya no existe." }, { status: 404 });
    if (resultado === "no_aplica") {
      return NextResponse.json({ error: "Esa certificación ya cambió de estado. Actualiza la lista." }, { status: 409 });
    }
    // La ficha sigue abierta al comentar: vuelve con la bitácora al día.
    if (accion === "comentar") return NextResponse.json({ certificacion: await leerCertificacion(id, true) });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("No se pudo cambiar la certificación RNPN", error);
    return NextResponse.json({ error: "No se pudo guardar. Intenta de nuevo." }, { status: 500 });
  }
}
