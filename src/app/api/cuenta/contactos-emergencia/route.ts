import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { puedeTenerPerfil } from "@/lib/cuenta";
import { COL_CONTACTOS_EMERGENCIA, guardarEnLista, type ContactoEmergencia } from "@/lib/contactosEmergencia";
import type { UserProfile } from "@/types";

// Contactos de emergencia (Mi perfil).
//   GET              los propios
//   GET ?uid=…       los de otra persona: solo el admin (ficha del empleado)
//   POST {contacto}  agrega uno, o corrige el que traiga `id`
//   DELETE ?id=…     quita uno
// Escribir es siempre sobre los propios: la persona sale del token.

const SIN_CACHE = { "Cache-Control": "private, no-store" };
const falla = (error: string, status: number, campo?: string) =>
  NextResponse.json({ error, ...(campo ? { campo } : {}) }, { status, headers: SIN_CACHE });

const documento = (uid: string) => adminDb.collection(COL_CONTACTOS_EMERGENCIA).doc(uid);
const listaDe = (datos: FirebaseFirestore.DocumentData | undefined): ContactoEmergencia[] =>
  Array.isArray(datos?.contactos) ? (datos.contactos as ContactoEmergencia[]) : [];

/** Quien llama, si su cuenta es personal y está vigente; si no, la respuesta de error. */
async function quienLlama(req: NextRequest): Promise<{ uid: string; role: string } | NextResponse> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return falla("No autorizado", 401);
  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(token)).uid;
  } catch {
    return falla("Sesión inválida", 401);
  }
  const perfil = (await adminDb.collection("usuarios").doc(uid).get()).data() as UserProfile | undefined;
  if (!perfil || perfil.activo === false || !puedeTenerPerfil(perfil)) return falla("No autorizado", 403);
  return { uid, role: perfil.role };
}

export async function GET(req: NextRequest) {
  try {
    const yo = await quienLlama(req);
    if (yo instanceof NextResponse) return yo;
    const uid = req.nextUrl.searchParams.get("uid") || yo.uid;
    if (uid !== yo.uid && yo.role !== "admin") return falla("No autorizado", 403);
    if (uid.includes("/")) return falla("Solicitud inválida", 400);
    return NextResponse.json({ contactos: listaDe((await documento(uid).get()).data()) }, { headers: SIN_CACHE });
  } catch (error) {
    console.error("No se pudieron leer los contactos de emergencia", error);
    return falla("No se pudieron leer los contactos. Intenta de nuevo.", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const yo = await quienLlama(req);
    if (yo instanceof NextResponse) return yo;
    const cuerpo = (await req.json().catch(() => null)) as { contacto?: unknown } | null;
    const ref = documento(yo.uid);
    const idNuevo = randomUUID();
    const r = await adminDb.runTransaction(async (tx) => {
      const resultado = guardarEnLista(listaDe((await tx.get(ref)).data()), cuerpo?.contacto, idNuevo);
      if (resultado.ok) tx.set(ref, { contactos: resultado.lista, actualizadoEn: FieldValue.serverTimestamp() });
      return resultado;
    });
    if (!r.ok) return falla(r.error, 400, r.campo);
    return NextResponse.json({ contactos: r.lista }, { headers: SIN_CACHE });
  } catch (error) {
    console.error("No se pudo guardar el contacto de emergencia", error);
    return falla("No se pudo guardar el contacto. Intenta de nuevo.", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const yo = await quienLlama(req);
    if (yo instanceof NextResponse) return yo;
    const id = req.nextUrl.searchParams.get("id");
    if (!id) return falla("Solicitud inválida", 400);
    const ref = documento(yo.uid);
    const contactos = await adminDb.runTransaction(async (tx) => {
      const antes = listaDe((await tx.get(ref)).data());
      const despues = antes.filter((c) => c.id !== id);
      if (despues.length !== antes.length) tx.set(ref, { contactos: despues, actualizadoEn: FieldValue.serverTimestamp() });
      return despues;
    });
    return NextResponse.json({ contactos }, { headers: SIN_CACHE });
  } catch (error) {
    console.error("No se pudo quitar el contacto de emergencia", error);
    return falla("No se pudo quitar el contacto. Intenta de nuevo.", 500);
  }
}
