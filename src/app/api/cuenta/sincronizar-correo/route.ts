import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

// Iguala usuarios/{uid}.email con el correo de inicio de sesión de Auth.
//
// Cuando la persona cambia su correo desde Mi perfil, Firebase solo lo cambia
// en Auth al confirmar el enlace (verifyBeforeUpdateEmail); el documento queda
// con el anterior. El AuthContext llama aquí al cargar la sesión si difieren.
// Solo toca el documento de quien llama y solo el campo `email`: el valor sale
// de Auth (servidor), nunca de lo que mande el navegador.
export async function POST(req: NextRequest) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(token)).uid;
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const registro = await adminAuth.getUser(uid);
  const email = registro.email?.trim().toLowerCase();
  if (!email) return NextResponse.json({ error: "La cuenta no tiene correo" }, { status: 400 });

  const ref = adminDb.collection("usuarios").doc(uid);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Sin perfil" }, { status: 404 });

  const actual = String(snap.data()?.email ?? "").trim().toLowerCase();
  if (actual !== email) {
    await ref.update({ email, correoActualizadoEn: FieldValue.serverTimestamp() });
  }
  return NextResponse.json({ email, actualizado: actual !== email });
}
