// Mi perfil (/mi-perfil): reglas puras de la cuenta de cada persona.
//
// La página es de las cuentas PERSONALES. No la tienen las sesiones anónimas
// (formulario público de transporte), las cuentas compartidas (`generico`:
// enfermería por servicio, estaciones de Consulta Externa) ni las cuentas de
// pantalla y speaker de Consulta Externa: no son de una persona.

import type { UserProfile, UserRole } from "@/types";
import { TIPO_MEDICO_CRITICO_LABEL } from "@/lib/cuidadosCriticos";

export const RUTA_MI_PERFIL = "/mi-perfil";

const ROLES_SIN_PERFIL: readonly UserRole[] = ["pantalla_ce", "mensajes_ce"];

type PerfilMinimo = Pick<UserProfile, "role" | "generico"> | null | undefined;

/** La cuenta es de una persona y puede abrir Mi perfil. */
export function puedeTenerPerfil(profile: PerfilMinimo): boolean {
  if (!profile) return false;
  if (profile.generico === true) return false;
  return !ROLES_SIN_PERFIL.includes(profile.role);
}

/** Pantalla de inicio de cada rol (la misma a la que manda el login). */
export function rutaInicio(role: UserRole | undefined): string {
  switch (role) {
    case "medico": return "/medico";
    case "psicologia": return "/psicologia";
    case "comite_lesiones": return "/comite-lesiones";
    case "enfermeria": return "/enfermeria";
    case "rrhh": return "/rrhh";
    case "transporte":
    case "motorista": return "/transporte";
    case "isbm_tecnico":
    case "isbm_supervisor":
    case "isbm_jefe": return "/isbm";
    case "consulta_externa": return "/consulta-externa";
    case "agenda_ce": return "/consulta-externa/citas-2027";
    case "trabajo_social_ce": return "/consulta-externa/trabajo-social";
    case "pantalla_ce": return "/consulta-externa/pantalla";
    case "mensajes_ce": return "/consulta-externa/mensajes";
    default: return "/dashboard";
  }
}

export const ETIQUETA_ROL: Record<UserRole, string> = {
  medico: "Médico",
  medico_licenciado_dimes: "Médico/Licenciado DIMES",
  esdomed: "Personal ESDOMED",
  asistente_esdomed: "Asistente administrativo ESDOMED",
  trabajo_social: "Trabajo Social",
  psicologia: "Psicología",
  comite_lesiones: "Lesiones intencionales / Adolescentes",
  admin: "Administración",
  enfermeria: "Enfermería",
  rrhh: "Recursos Humanos",
  transporte: "Jefatura de Transporte",
  motorista: "Motorista",
  isbm_tecnico: "Técnico ISBM",
  isbm_supervisor: "Supervisor ISBM",
  isbm_jefe: "Jefatura ISBM",
  consulta_externa: "Estación de Consulta Externa",
  agenda_ce: "Agenda de citas Consulta Externa",
  pantalla_ce: "Pantalla de llamados",
  mensajes_ce: "Mensajes a pantalla",
  trabajo_social_ce: "Trabajo Social Consulta Externa",
};

export function etiquetaRol(profile: Pick<UserProfile, "role" | "tipoMedico">): string {
  if (profile.role === "medico" && profile.tipoMedico) return TIPO_MEDICO_CRITICO_LABEL[profile.tipoMedico];
  return ETIQUETA_ROL[profile.role] ?? profile.role;
}

/** Servicio(s) o área de la persona, para mostrar; null si no aplica. */
export function servicioOArea(profile: Pick<UserProfile, "servicios" | "servicio" | "puesto">): string | null {
  if (profile.servicios?.length) return profile.servicios.join(", ");
  if (profile.servicio) return profile.servicio;
  if (profile.puesto) return profile.puesto;
  return null;
}

/** Hasta dos iniciales: primera letra del primer nombre y del primer apellido. */
export function iniciales(nombre: string | null | undefined): string {
  const palabras = String(nombre ?? "")
    .replace(/[^\p{L}\s]/gu, " ")
    .split(/\s+/)
    .filter((p) => p.length > 1 || /\p{Lu}/u.test(p));
  if (palabras.length === 0) return "?";
  const primera = palabras[0][0];
  // Nombres en orden natural ("Ana María López Gómez"): con 4 palabras o más,
  // el primer apellido es la tercera; con 2 o 3, la segunda.
  const apellido = palabras.length >= 4 ? palabras[2] : palabras[1];
  return (primera + (apellido?.[0] ?? "")).toUpperCase();
}

/** Correos sintéticos del sistema (no son buzones reales). */
export function esCorreoInterno(correo: string | null | undefined): boolean {
  return /\.local$/i.test(String(correo ?? "").trim());
}

export function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

/** Valida el correo personal que escribe la persona. Devuelve el error o null. */
export function validarCorreoPersonal(correo: string, actual?: string | null): string | null {
  const c = normalizarCorreo(correo);
  if (!c) return "Escribe tu correo.";
  if (c.length > 254 || !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(c)) return "El correo no es válido.";
  if (esCorreoInterno(c)) return "Escribe un correo real (personal o institucional), no uno interno del sistema.";
  if (actual && c === normalizarCorreo(actual)) return "Ese ya es tu correo actual.";
  return null;
}

/** Tipos de imagen que se aceptan para la foto de perfil. */
export const TIPOS_FOTO = ["image/jpeg", "image/png", "image/webp"] as const;
/** Tamaño máximo del archivo ORIGINAL que se acepta (luego se reduce a ~256 px). */
export const MAX_FOTO_ORIGINAL_BYTES = 15 * 1024 * 1024;
/** Lado de la foto guardada (cuadrada). */
export const LADO_FOTO = 256;

export function validarArchivoFoto(archivo: { type: string; size: number }): string | null {
  if (!(TIPOS_FOTO as readonly string[]).includes(archivo.type)) return "La foto debe ser JPG, PNG o WEBP.";
  if (archivo.size > MAX_FOTO_ORIGINAL_BYTES) return "La imagen es demasiado grande (máximo 15 MB).";
  return null;
}
