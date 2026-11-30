import { NextRequest, NextResponse } from "next/server";
import { adminAuth } from "@/lib/firebase-admin";
import { normalizarCorreo, validarCorreoPersonal } from "@/lib/cuenta";

// Antes de mandar el enlace de verificación (Mi perfil → correo personal), el
// navegador pregunta si el correo ya lo usa otra cuenta. Con la protección
// contra enumeración de Firebase, verifyBeforeUpdateEmail no lo dice: el
// enlace llegaría y fallaría al abrirlo. Solo para sesiones de personal (no
// anónimas), así que no expone el padrón a cualquiera.
export async function POST(req: NextRequest) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let uid: string;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (decoded.firebase?.sign_in_provider === "anonymous") {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
    uid = decoded.uid;
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  let correo = "";
  try {
    correo = normalizarCorreo(String((await req.json())?.correo ?? ""));
  } catch {
    return NextResponse.json({ error: "Solicitud inválida" }, { status: 400 });
  }
  const invalido = validarCorreoPersonal(correo);
  if (invalido) return NextResponse.json({ disponible: false, error: invalido }, { status: 400 });

  try {
    const otro = await adminAuth.getUserByEmail(correo);
    if (otro.uid === uid) return NextResponse.json({ disponible: false, error: "Ese ya es tu correo actual." });
    return NextResponse.json({ disponible: false, error: "Ese correo ya lo usa otra cuenta del sistema." });
  } catch (err) {
    if ((err as { code?: string })?.code === "auth/user-not-found") {
      return NextResponse.json({ disponible: true });
    }
    throw err;
  }
}
