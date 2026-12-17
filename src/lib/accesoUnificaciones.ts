// Quién entra a la Unificación de expedientes (pedido del usuario, 2026-12-17).
// Lógica pura: la usan los menús, las pantallas y las rutas de API, para que no
// se desalineen.

type Rol = string | null | undefined;

/** En el panel de ESDOMED (grupo Pacientes). */
export const RUTA_UNIFICACIONES = "/dashboard/unificaciones";
/** La misma pantalla para las digitadoras de Consulta Externa, que no abren el panel. */
export const RUTA_UNIFICACIONES_CE = "/consulta-externa/unificaciones";

/** Reportan y ven el listado: todo ESDOMED, el admin y las digitadoras de Consulta Externa (Paola y Kathya). */
export const gestionaUnificaciones = (rol: Rol): boolean =>
  rol === "esdomed" || rol === "asistente_esdomed" || rol === "admin" || rol === "agenda_ce";

/** Abren el listado: quienes las reportan y DIMES, que solo lo consulta (pedido del usuario, 2026-12-17). */
export const veUnificaciones = (rol: Rol): boolean => gestionaUnificaciones(rol) || rol === "medico_licenciado_dimes";

/** Dónde tiene cada quien la pantalla: `agenda_ce` solo entra a Consulta Externa. */
export const rutaUnificaciones = (rol: Rol): string => (rol === "agenda_ce" ? RUTA_UNIFICACIONES_CE : RUTA_UNIFICACIONES);

/**
 * Reciben el aviso "este expediente se unificó con…" donde se consulta un
 * paciente: además de quien las reporta, quienes abren Buscar paciente. Solo ven
 * los dos números y la fecha, no quién la reportó.
 */
export const consultaUnificacion = (rol: Rol): boolean =>
  gestionaUnificaciones(rol) || rol === "medico" || rol === "psicologia" || rol === "trabajo_social";

/** Anula quien la reportó; el admin y el asistente ESDOMED, cualquiera. */
export const anulaUnificacion = (rol: Rol, uid: string, reportadoPorId: string): boolean =>
  rol === "admin" || rol === "asistente_esdomed" || (gestionaUnificaciones(rol) && uid !== "" && uid === reportadoPorId);
