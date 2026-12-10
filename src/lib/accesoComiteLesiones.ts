import type { UserProfile } from "@/types";

// Quién entra al módulo del Comité de Lesiones Intencionales y con qué alcance.
// El acceso va por ROL (comite_lesiones, psicologia, trabajo_social) salvo para
// los médicos, que es por PERSONA: la marca `apoyaComiteLesiones` del perfil
// (se activa desde /dashboard/usuarios; las reglas la leen del mismo perfil).

/** Médico marcado para apoyar al comité. */
export function apoyaComiteLesiones(profile?: UserProfile | null) {
  return profile?.role === "medico" && profile.apoyaComiteLesiones === true;
}

/** Ve el módulo COMPLETO (incluye Ingresos adolescentes y Reportes). */
export function veComiteCompleto(profile?: UserProfile | null) {
  return profile?.role === "comite_lesiones" || apoyaComiteLesiones(profile);
}

/**
 * ESDOMED (y el admin) consultan los avisos CONAPINA/FGR desde su dashboard en
 * SOLO LECTURA: ven lo que ha caído y en qué va, pero no reciben casos ni suben
 * oficios. Las reglas les dan únicamente `read`.
 */
export function soloConsultaAvisos(profile?: UserProfile | null) {
  return profile?.role === "esdomed" || profile?.role === "asistente_esdomed" || profile?.role === "admin";
}

/**
 * El admin consulta los ingresos por lesión desde Reportes en SOLO LECTURA: ve
 * el tamizaje y lo que decidió el comité, pero no revisa casos ni le pide avisos
 * a los médicos (las reglas tampoco lo dejan). ESDOMED no entra: las reglas no
 * le abren las revisiones del comité.
 */
export function soloConsultaIngresosLesion(profile?: UserProfile | null) {
  return profile?.role === "admin";
}
