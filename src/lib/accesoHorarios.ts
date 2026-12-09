// Quién ve qué en los horarios de ESDOMED (pedido del usuario, 2026-12-09: al
// publicarse el plan de enero de 2027 alguien vio el horario de otra persona y
// hubo un disgusto). Desde entonces cada quien ve SOLO su horario, ni siquiera
// el de su grupo, y los planes los ven y editan únicamente los admin. El
// asistente administrativo quedó como cualquier otro empleado.
//
// Lo mismo está en firestore.rules (planes_trabajo, vacaciones_programadas,
// planes_trabajo_areas, tramites_personal) y en storage.rules (tramites): si
// esto cambia, se cambia allá también.

type Rol = string | null | undefined;

/**
 * Ve y edita los horarios de todos: planes de trabajo, vacaciones programadas,
 * Mi grupo, Personal por día, "Tu equipo" del Inicio, Horarios por área y
 * Gestión de trámites (donde salen permisos e incapacidades con sus fechas).
 */
export const gestionaHorarios = (rol: Rol): boolean => rol === "admin";

const ROLES_CON_HORARIO: readonly string[] = ["esdomed", "asistente_esdomed", "admin", "agenda_ce"];

/** Tiene horario propio en el plan de ESDOMED: puede abrir "Mi horario". */
export const tieneHorarioPropio = (rol: Rol): boolean => !!rol && ROLES_CON_HORARIO.includes(rol);
