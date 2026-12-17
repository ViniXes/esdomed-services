// Quién llama a una ruta de API. Solo para el servidor: usa el Admin SDK.

import type { NextRequest } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";

export interface QuienLlama {
  uid: string;
  nombre: string;
  rol: string;
}

/** La persona de la sesión, si su cuenta está vigente y su rol pasa el permiso; si no, null. */
export async function quienLlama(req: NextRequest, permiso: (rol: string) => boolean): Promise<QuienLlama | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  try {
    const { uid } = await adminAuth.verifyIdToken(token);
    const perfil = (await adminDb.collection("usuarios").doc(uid).get()).data();
    const rol = String(perfil?.role ?? "");
    if (!perfil || perfil.activo === false || !permiso(rol)) return null;
    return { uid, nombre: String(perfil.nombre ?? "").replace(/\s+/g, " ").trim(), rol };
  } catch {
    return null;
  }
}
