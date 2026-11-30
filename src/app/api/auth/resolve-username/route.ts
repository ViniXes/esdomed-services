import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { normalizarUsername } from "@/lib/username";

// Traduce un username a su correo para que el cliente haga el signIn normal.
// Es pre-login (sin sesión), por eso corre en el servidor con el admin SDK; las
// reglas de Firestore impiden leer `usuarios` sin autenticarse. Devuelve siempre
// un error genérico si no existe, para no revelar qué usernames están registrados.
//
// El correo sale de Auth (adminAuth.getUser), no del documento: cuando la
// persona cambia su correo desde Mi perfil, Auth cambia al confirmar el enlace y
// el documento se iguala hasta su próxima sesión. Leerlo del documento dejaría
// a esa persona sin poder entrar con su usuario en ese intervalo.
export async function POST(req: NextRequest) {
  let username = "";
  try {
    const body = await req.json();
    username = normalizarUsername(body?.username);
  } catch {
    return NextResponse.json({ error: "Solicitud invalida" }, { status: 400 });
  }
  if (!username) return NextResponse.json({ error: "Credenciales incorrectas" }, { status: 404 });

  const snap = await adminDb.collection("usuarios").where("username", "==", username).limit(1).get();
  if (snap.empty) return NextResponse.json({ error: "Credenciales incorrectas" }, { status: 404 });

  const doc = snap.docs[0];
  let email: string | null = null;
  try {
    email = (await adminAuth.getUser(doc.id)).email ?? null;
  } catch {
    // Sin cuenta en Auth (o Auth no responde): se usa el del documento.
  }
  email = email ?? doc.data().email ?? null;
  if (!email) return NextResponse.json({ error: "Credenciales incorrectas" }, { status: 404 });

  return NextResponse.json({ email });
}
