// Bandeja de Solicitudes SIS (usuarios nuevos y reposiciones de firma médica):
// lo que la pantalla necesita para buscar, contar, mostrar y exportar.
// Lógica pura: los datos llegan de las API (Admin SDK) ya como texto.

import type { EstadoSolicitudLlaveSis } from "@/types";
import { coincideTexto, fechaHoraRegistro } from "@/lib/sisFormato";
import {
  CARGOS_USUARIO_SIS, TIPOS_DOCUMENTO_SIS, type EstadoSolicitudSis, type TipoDocumentoSis,
} from "@/lib/solicitudesUsuarioSis";

/** Solicitud de usuario SIS tal como la devuelve `GET /api/solicitudes-usuarios-sis`. */
export interface SolicitudUsuarioSis {
  id: string;
  nombre: string;
  tipoDocumento?: TipoDocumentoSis;
  numeroDocumento?: string | null;
  dui?: string | null;
  correo: string;
  telefono: string;
  cargo: string;
  otroCargo?: string | null;
  numeroJunta?: string | null;
  yaTuvoUsuario: string;
  especialidad: string;
  otraEspecialidad?: string | null;
  esResidente: string;
  servicio: string;
  servicioNoListado?: boolean;
  autorizadoPor: string;
  estado: EstadoSolicitudSis;
  usuarioSis?: string | null;
  notaAdmin?: string | null;
  creadoEn: string | null;
  actualizadoEn: string | null;
  estadoActualizadoPorNombre?: string | null;
  estadoActualizadoEn?: string | null;
  llavesSisEnviadasPorNombre?: string | null;
  llavesSisEnviadasEn?: string | null;
  // El respaldo de la llave solo llega a quien gestiona el SIS.
  llaveSisArchivoNombre?: string | null;
  llaveSisArchivoTamano?: number | null;
  llaveSisArchivoSubidoPorNombre?: string | null;
  llaveSisArchivoSubidoEn?: string | null;
}

/** Reposición de firma médica tal como la devuelve `GET /api/solicitudes-reposicion-llave-sis`. */
export interface SolicitudReposicionSis {
  id: string;
  medicoNombre: string;
  medicoJvpm?: string | null;
  medicoServicios?: string[];
  estado: EstadoSolicitudLlaveSis;
  notaAdmin?: string | null;
  creadoEn: string | null;
  actualizadoEn: string | null;
  estadoActualizadoPorNombre?: string | null;
  estadoActualizadoEn?: string | null;
  llaveGeneradaPorNombre?: string | null;
  llaveGeneradaEn?: string | null;
  llaveSisEntregadaPorNombre?: string | null;
  llaveSisEntregadaEn?: string | null;
  llaveSisArchivoNombre?: string | null;
  llaveSisArchivoTamano?: number | null;
  llaveSisArchivoSubidoPorNombre?: string | null;
  llaveSisArchivoSubidoEn?: string | null;
}

export const ESTADOS_SOLICITUD_SIS: readonly EstadoSolicitudSis[] = ["pendiente", "en_proceso", "creado", "rechazado"];
export const ESTADOS_REPOSICION_SIS: readonly EstadoSolicitudLlaveSis[] = [
  "pendiente", "en_proceso", "llave_generada", "entregada", "rechazada",
];

/** Estados de la reposición en los que ya hay una llave que respaldar. */
export const admiteRespaldoReposicion = (estado: EstadoSolicitudLlaveSis): boolean =>
  estado === "llave_generada" || estado === "entregada";

// ── Solicitud de usuario ──

const CARGOS_MEDICOS = new Set(["medico_interno", "medico_radiologo", "medico_licenciado"]);

/** Solo a los médicos se les envían llaves SIS (firma) después de crear el usuario. */
export const esSolicitudMedica = (s: Pick<SolicitudUsuarioSis, "cargo">): boolean => CARGOS_MEDICOS.has(s.cargo);

/** Tipo de empleado: lo que escribió en "otro", o el nombre del catálogo. */
export function cargoSolicitud(s: Pick<SolicitudUsuarioSis, "cargo" | "otroCargo">): string {
  return s.otroCargo || CARGOS_USUARIO_SIS.find((c) => c.value === s.cargo)?.label || s.cargo;
}

export function documentoSolicitud(s: Pick<SolicitudUsuarioSis, "numeroDocumento" | "dui">): string {
  return s.numeroDocumento || s.dui || "—";
}

/** Las solicitudes viejas no guardaron el tipo: eran todas DUI. */
export function tipoDocumentoSolicitud(s: Pick<SolicitudUsuarioSis, "tipoDocumento">): string {
  return TIPOS_DOCUMENTO_SIS.find((t) => t.value === s.tipoDocumento)?.label || "DUI";
}

export function especialidadSolicitud(s: Pick<SolicitudUsuarioSis, "especialidad" | "otraEspecialidad">): string {
  return s.otraEspecialidad || s.especialidad || "";
}

const soloDigitos = (valor: unknown) => String(valor ?? "").replace(/\D/g, "");

/**
 * Busca en nombre, documento, tipo de empleado, servicio, especialidad, correo y
 * usuario asignado. El documento se compara también sin guion ("012345678").
 */
export function coincideSolicitudUsuario(s: SolicitudUsuarioSis, texto: string): boolean {
  const documento = documentoSolicitud(s);
  return coincideTexto(texto, [
    s.nombre, documento, soloDigitos(documento), cargoSolicitud(s), s.servicio, especialidadSolicitud(s), s.correo, s.usuarioSis,
  ]);
}

/** Filas del Excel de "Creados en SIS", con las mismas columnas de siempre. */
export function filasExcelCreados(lista: SolicitudUsuarioSis[]): Record<string, string>[] {
  return lista.map((s) => ({
    "Fecha de solicitud": fechaHoraRegistro(s.creadoEn),
    Nombre: s.nombre,
    "Tipo de documento": tipoDocumentoSolicitud(s),
    "N° de documento": documentoSolicitud(s),
    Correo: s.correo,
    Teléfono: s.telefono,
    "Tipo de empleado": cargoSolicitud(s),
    "Junta / registro": s.numeroJunta || "",
    "Usuario SIS previo": s.yaTuvoUsuario === "si" ? "Sí" : "No",
    Especialidad: especialidadSolicitud(s),
    "Médico residente": s.esResidente === "si" ? "Sí" : "No",
    Servicio: s.servicio,
    "Jefatura que autoriza": s.autorizadoPor,
    "Usuario asignado en SIS": s.usuarioSis || "",
    "Llaves SIS enviadas": s.llavesSisEnviadasEn
      ? `${s.llavesSisEnviadasPorNombre || ""} · ${fechaHoraRegistro(s.llavesSisEnviadasEn)}`.trim()
      : "",
  }));
}

// ── Reposición de firma ──

export function serviciosReposicion(s: Pick<SolicitudReposicionSis, "medicoServicios">): string {
  return (s.medicoServicios ?? []).join(" / ");
}

/** Busca en el nombre del médico, su JVPM y sus servicios. */
export function coincideReposicion(s: SolicitudReposicionSis, texto: string): boolean {
  return coincideTexto(texto, [s.medicoNombre, s.medicoJvpm, ...(s.medicoServicios ?? [])]);
}

// ── Lista ──

/** El filtro de la bandeja: un estado, o todas. */
export type FiltroEstado<E extends string> = E | "todas";

/** Cuántas hay en cada estado, y el total: los números de los segmentos. */
export function contarPorEstado<E extends string>(
  lista: readonly { estado: E }[],
  estados: readonly E[],
): Record<FiltroEstado<E>, number> {
  const conteo = { todas: lista.length } as Record<FiltroEstado<E>, number>;
  for (const estado of estados) conteo[estado] = 0;
  for (const item of lista) {
    if (item.estado in conteo) conteo[item.estado] += 1;
  }
  return conteo;
}

export function filtrarPorEstado<T extends { estado: string }>(lista: readonly T[], filtro: string): T[] {
  return filtro === "todas" ? [...lista] : lista.filter((item) => item.estado === filtro);
}

/** "250 KB", "1.4 MB"; vacío si no se sabe. */
export function tamanoArchivo(bytes?: number | null): string {
  if (!bytes) return "";
  const megas = bytes >= 1024 * 1024;
  return `${(bytes / (megas ? 1024 * 1024 : 1024)).toFixed(megas ? 1 : 0)} ${megas ? "MB" : "KB"}`;
}
