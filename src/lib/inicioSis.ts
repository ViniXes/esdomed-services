// Datos del Inicio de DIMES: lo último que pasó con los usuarios del SIS. Los
// arma `GET /api/sis/inicio` con Admin SDK (las colecciones no tienen reglas).

import type { EstadoSolicitudSis } from "@/lib/solicitudesUsuarioSis";
import type { BajaSis } from "@/lib/usuariosSisDeshabilitados";

/** Cuántas solicitudes y cuántas bajas trae el Inicio: lo último, no la lista. */
export const RECIENTES_EN_INICIO_SIS = 5;

export interface SolicitudInicioSis {
  id: string;
  nombre: string;
  /** Tipo de empleado, ya con su nombre del catálogo. */
  tipoUsuario: string;
  servicio: string;
  estado: EstadoSolicitudSis;
  creadoEn: string | null;
}

export interface InicioSis {
  /** Bajas vigentes en total (sin las anuladas). */
  bajasVigentes: number;
  /** Las últimas bajas reportadas, sin las anuladas. */
  ultimasBajas: BajaSis[];
  /** Las últimas solicitudes de usuario, en cualquier estado. */
  ultimasSolicitudes: SolicitudInicioSis[];
}
