// Quién hace qué con las certificaciones del RNPN (pedido del usuario,
// 2026-12-17): Trabajo Social reporta que entregó y ESDOMED confirma que recibió
// y archivó. Cada área hace solo su parte. Lógica pura: la usan los menús, las
// pantallas y las rutas de API, para que no se desalineen.

import type { EstadoCertificacion } from "@/lib/certificacionesRnpn";

type Rol = string | null | undefined;

export const RUTA_CERTIFICACIONES = "/dashboard/certificaciones-rnpn";
export const RUTA_ENTREGAR_CERTIFICACIONES = `${RUTA_CERTIFICACIONES}/entregar`;

/** Reporta la entrega: Trabajo Social de hospitalización (el de Consulta Externa queda fuera de momento). */
export const entregaCertificaciones = (rol: Rol): boolean => rol === "trabajo_social";

/** Confirma de recibido y archiva: todo ESDOMED y el admin. */
export const recibeCertificaciones = (rol: Rol): boolean =>
  rol === "esdomed" || rol === "asistente_esdomed" || rol === "admin";

/** Las dos áreas ven las pendientes, el registro y dónde quedó la de un paciente. */
export const veCertificaciones = (rol: Rol): boolean => entregaCertificaciones(rol) || recibeCertificaciones(rol);

export type AccionCertificacion = "recibir" | "no_recibida" | "corregir" | "anular" | "comentar";

/**
 * Lo que puede hacer cada quien según en qué va. Trabajo Social corrige, vuelve a
 * entregar o anula mientras no esté archivada (cualquiera del equipo: se cubren
 * los turnos). Una archivada solo la anulan el admin y el asistente ESDOMED; en
 * su bitácora comenta cualquiera de ESDOMED.
 */
export function puedeCertificacion(accion: AccionCertificacion, rol: Rol, estado: EstadoCertificacion): boolean {
  if (estado === "anulada") return false;
  if (accion === "recibir" || accion === "no_recibida") return recibeCertificaciones(rol) && estado === "entregada";
  const sinArchivar = estado !== "archivada";
  if (accion === "comentar") return recibeCertificaciones(rol) && !sinArchivar;
  if (accion === "corregir") return entregaCertificaciones(rol) && sinArchivar;
  return (entregaCertificaciones(rol) && sinArchivar) || rol === "admin" || rol === "asistente_esdomed";
}
