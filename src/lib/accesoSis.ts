// Quién entra a lo del SIS (solicitudes de usuario, reposiciones de firma y
// usuarios deshabilitados). Lógica pura: la usan el menú, las pantallas y las
// rutas de API, para que no se desalineen.

export const RUTA_SOLICITUDES_SIS = "/dashboard/solicitudes-usuarios-sis";
export const RUTA_BAJAS_SIS = "/dashboard/usuarios-sis-deshabilitados";
export const RUTA_REPORTAR_BAJA_SIS = `${RUTA_BAJAS_SIS}/reportar`;

type Rol = string | null | undefined;

/** Crean usuarios y llaves del SIS y reportan bajas: admin y asistente ESDOMED. */
export const gestionaSis = (rol: Rol): boolean => rol === "admin" || rol === "asistente_esdomed";

/** DIMES: consulta lo del SIS, sin editar nada. */
export const esDimes = (rol: Rol): boolean => rol === "medico_licenciado_dimes";

/** Abren las pantallas del SIS: quienes gestionan y DIMES. */
export const consultaSis = (rol: Rol): boolean => gestionaSis(rol) || esDimes(rol);
