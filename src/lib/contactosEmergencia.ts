// Contactos de emergencia del personal (Mi perfil): a quién llamar si a la
// persona le pasa algo. Cada quien escribe los suyos.
//
// Van en contactos_emergencia/{uid} y NO en usuarios/{uid}, porque ese documento
// lo lee casi cualquier cuenta del sistema y estos son datos de terceros. La
// colección no tiene reglas a propósito: todo pasa por
// /api/cuenta/contactos-emergencia (los ven su dueño y el admin).
//
// Pura: la usan la API, la pantalla y scripts/test-contactos-emergencia.mjs.

import { nombrePropio } from "@/lib/consultaExterna/nombres";
import { PARENTESCOS } from "@/lib/parentescos";
import { normalizarTelefono } from "@/lib/telefono";

export const COL_CONTACTOS_EMERGENCIA = "contactos_emergencia";
export const MAX_CONTACTOS_EMERGENCIA = 5;
export const MAX_NOMBRE_CONTACTO = 120;

export type CampoContacto = "nombre" | "parentesco" | "telefono";
export type DatosContacto = Record<CampoContacto, string>;
export interface ContactoEmergencia extends DatosContacto { id: string }

export const contactoVacio = (): DatosContacto => ({ nombre: "", parentesco: "", telefono: "" });

type Falla = { ok: false; error: string; campo?: CampoContacto };

/** Revisa y limpia lo escrito. Es la misma revisión en la pantalla y en la API. */
export function validarContacto(datos: unknown): { ok: true; datos: DatosContacto } | Falla {
  const o = (datos && typeof datos === "object" ? datos : {}) as Record<string, unknown>;
  const nombre = nombrePropio(String(o.nombre ?? ""));
  if (!nombre) return { ok: false, campo: "nombre", error: "Escribe el nombre del familiar." };
  if ((nombre.match(/\p{L}/gu) ?? []).length < 3 || /\d/.test(nombre)) {
    return { ok: false, campo: "nombre", error: "Escribe el nombre del familiar solo con letras." };
  }
  if (nombre.length > MAX_NOMBRE_CONTACTO) return { ok: false, campo: "nombre", error: "El nombre es demasiado largo." };

  const parentesco = String(o.parentesco ?? "");
  if (!(PARENTESCOS as readonly string[]).includes(parentesco)) {
    return { ok: false, campo: "parentesco", error: "Elige el parentesco." };
  }

  const telefono = normalizarTelefono(o.telefono);
  if (telefono === "") return { ok: false, campo: "telefono", error: "Escribe el número de contacto." };
  if (telefono === null) {
    return { ok: false, campo: "telefono", error: "El número no es válido. Son 8 dígitos; si es de otro país, escríbelo con + y su código." };
  }
  return { ok: true, datos: { nombre, parentesco, telefono } };
}

/**
 * La lista con el contacto agregado o, si trae el `id` de uno guardado, con ese
 * corregido en su mismo lugar. `idNuevo` solo se usa al agregar.
 */
export function guardarEnLista(
  lista: ContactoEmergencia[],
  entrada: unknown,
  idNuevo: string,
): { ok: true; lista: ContactoEmergencia[] } | Falla {
  const revisado = validarContacto(entrada);
  if (!revisado.ok) return revisado;
  const { datos } = revisado;
  const id = String((entrada as { id?: unknown }).id ?? "");

  if (id && !lista.some((c) => c.id === id)) {
    return { ok: false, error: "Ese contacto ya no está en tu lista. Recarga la página." };
  }
  // El mismo número sí puede repetirse con otro nombre (un teléfono de casa).
  if (lista.some((c) => c.id !== id && c.telefono === datos.telefono && c.nombre.toLowerCase() === datos.nombre.toLowerCase())) {
    return { ok: false, error: "Ese contacto ya está en tu lista." };
  }
  if (id) return { ok: true, lista: lista.map((c) => (c.id === id ? { id, ...datos } : c)) };
  if (lista.length >= MAX_CONTACTOS_EMERGENCIA) {
    return { ok: false, error: `Puedes tener hasta ${MAX_CONTACTOS_EMERGENCIA} contactos. Quita uno para agregar otro.` };
  }
  return { ok: true, lista: [...lista, { id: idNuevo, ...datos }] };
}

/** Enlace para llamar desde el celular. */
export const enlaceLlamada = (telefono: string): string => `tel:${telefono.replace(/[^\d+]/g, "")}`;
