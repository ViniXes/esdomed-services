// Lado servidor de "Usuarios SIS deshabilitados" (ver `usuariosSisDeshabilitados.ts`).
// Solo para rutas de API: usa el Admin SDK. La colección no tiene reglas: el
// navegador nunca la lee ni la escribe.

import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { consultaSis } from "@/lib/accesoSis";
import { claveTexto } from "@/lib/sisFormato";
import {
  COLECCION_BAJAS_SIS,
  MAX_BAJAS_SIS,
  ordenarBajas,
  type BajaSis,
  type DatosBajaSis,
} from "@/lib/usuariosSisDeshabilitados";

export interface QuienSis {
  uid: string;
  nombre: string;
  rol: string;
}

/** Quién llama, si su cuenta entra a lo del SIS (gestión o consulta); si no, null. */
export async function quienLlamaSis(req: NextRequest): Promise<QuienSis | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const data = (await adminDb.collection("usuarios").doc(decoded.uid).get()).data();
    const rol = String(data?.role ?? "");
    if (!data || data.activo === false || !consultaSis(rol)) return null;
    return { uid: decoded.uid, nombre: String(data.nombre ?? "").trim(), rol };
  } catch {
    return null;
  }
}

const coleccion = () => adminDb.collection(COLECCION_BAJAS_SIS);

function texto(valor: unknown): string {
  return String(valor ?? "").trim();
}

function fechaIso(valor: unknown): string | null {
  return (valor as { toDate?: () => Date } | undefined)?.toDate?.().toISOString() ?? null;
}

/** El documento tal como lo ve la pantalla: sin uids ni la clave de búsqueda. */
export function aBajaSis(doc: FirebaseFirestore.DocumentSnapshot): BajaSis {
  const d = doc.data() ?? {};
  return {
    id: doc.id,
    nombre: texto(d.nombre),
    tipoUsuario: texto(d.tipoUsuario),
    tipoUsuarioEtiqueta: texto(d.tipoUsuarioEtiqueta),
    fechaBajaRrhh: texto(d.fechaBajaRrhh),
    fechaBaja: texto(d.fechaBaja),
    estado: d.estado === "anulada" ? "anulada" : "vigente",
    reportadoPorNombre: texto(d.reportadoPorNombre),
    reportadoEn: fechaIso(d.reportadoEn),
    anuladaPorNombre: texto(d.anuladaPorNombre) || null,
    anuladaEn: fechaIso(d.anuladaEn),
    motivoAnulacion: texto(d.motivoAnulacion) || null,
  };
}

/** Las bajas reportadas, de la más reciente a la más vieja (también las anuladas). */
export async function leerBajasSis(): Promise<{ bajas: BajaSis[]; hayMas: boolean }> {
  const snap = await coleccion().orderBy("fechaBaja", "desc").limit(MAX_BAJAS_SIS).get();
  return { bajas: ordenarBajas(snap.docs.map(aBajaSis)), hayMas: snap.size >= MAX_BAJAS_SIS };
}

/** Bajas ya reportadas de una persona, por nombre sin tildes ni mayúsculas. */
export async function bajasDePersona(nombre: string): Promise<BajaSis[]> {
  const clave = claveTexto(nombre);
  if (!clave) return [];
  const snap = await coleccion().where("nombreClave", "==", clave).limit(20).get();
  return ordenarBajas(snap.docs.map(aBajaSis));
}

/** La misma persona ya tiene una baja vigente con esa fecha de baja del SIS. */
export class BajaSisRepetida extends Error {
  constructor() {
    super("baja repetida");
    this.name = "BajaSisRepetida";
  }
}

/**
 * Guarda la baja con quién la reporta y la hora del servidor. Si la misma
 * persona ya tiene una baja vigente ese mismo día lanza `BajaSisRepetida`; se
 * comprueba dentro de la transacción para que dos reportes a la vez no dupliquen.
 */
export async function crearBajaSis(datos: DatosBajaSis, quien: QuienSis): Promise<string> {
  const nombreClave = claveTexto(datos.nombre);
  const ref = coleccion().doc();
  await adminDb.runTransaction(async (tx) => {
    const mismas = await tx.get(coleccion().where("nombreClave", "==", nombreClave).limit(50));
    const repetida = mismas.docs.some((doc) => {
      const d = doc.data();
      return d.estado !== "anulada" && d.fechaBaja === datos.fechaBaja;
    });
    if (repetida) throw new BajaSisRepetida();
    tx.create(ref, {
      nombre: datos.nombre,
      nombreClave,
      tipoUsuario: datos.tipoUsuario,
      tipoUsuarioEtiqueta: datos.tipoUsuarioEtiqueta,
      fechaBajaRrhh: datos.fechaBajaRrhh,
      fechaBaja: datos.fechaBaja,
      estado: "vigente",
      reportadoPorId: quien.uid,
      reportadoPorNombre: quien.nombre,
      reportadoEn: FieldValue.serverTimestamp(),
    });
  });
  return ref.id;
}

export type ResultadoAnulacion = "anulada" | "no_existe" | "ya_anulada";

/**
 * Anula una baja reportada por error. No se borra: queda en la tabla con quién
 * la anuló, cuándo y por qué. Una anulada no se reactiva; se reporta de nuevo.
 */
export async function anularBajaSis(id: string, motivo: string, quien: QuienSis): Promise<ResultadoAnulacion> {
  const ref = coleccion().doc(id);
  return adminDb.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return "no_existe";
    if (snap.data()?.estado === "anulada") return "ya_anulada";
    tx.update(ref, {
      estado: "anulada",
      anuladaPorId: quien.uid,
      anuladaPorNombre: quien.nombre,
      anuladaEn: FieldValue.serverTimestamp(),
      motivoAnulacion: motivo,
    });
    return "anulada";
  });
}
