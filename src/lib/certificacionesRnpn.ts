// Certificaciones del RNPN (partidas, registro de DUI…) que Trabajo Social le
// entrega a ESDOMED para archivarlas. Trabajo Social reporta la entrega y ESDOMED
// confirma con el papel en la mano: entregada → archivada, o no recibida si no
// llegó. No son solo de fallecidos, así que van aparte de los certificados de
// defunción, aunque comparten gaveta. Lógica pura: sin Firestore ni React.

import { ARCHIVO_RESGUARDO } from "@/lib/fallecidos";
import { coincideTexto, fechaHoraRegistro, hoyElSalvador } from "@/lib/sisFormato";
import { esExpediente, normalizarExpediente, validarPaciente } from "@/lib/unificacionesExpediente";
import { esFechaReal, fechaBajaNumerica, type Validado } from "@/lib/usuariosSisDeshabilitados";

export const COLECCION_CERTIFICACIONES = "certificaciones_rnpn";

/**
 * Se puede reportar una entrega de cualquier día pasado (pedido del usuario,
 * 2026-12-17: el calendario va libre). Este límite solo ataja un año mal elegido.
 */
export const FECHA_MINIMA_CERTIFICACION = "2020-01-01";
/** Se conservan diez años y luego se destruyen; no salen del archivero. */
export const ANIOS_CONSERVACION = 10;
/** Días sin confirmar a partir de los que la fila lo avisa. */
export const DIAS_SIN_CONFIRMAR = 3;
export const MAX_POR_ENTREGA = 30;
export const NUMERO_MAX = 40;
export const DETALLE_MAX = 80;
export const OBSERVACION_MAX = 300;
export const COMENTARIO_MAX = 500;

// ── Catálogo: lo que emite el RNPN ──

export interface TipoCertificacion {
  id: string;
  nombre: string;
  grupo: "Partidas" | "DUI" | "Otras";
}

/** El id se guarda: no cambiarlo. "otra" pide escribir cuál. */
export const TIPOS_CERTIFICACION: readonly TipoCertificacion[] = [
  { id: "partida_nacimiento", nombre: "Partida de nacimiento", grupo: "Partidas" },
  { id: "partida_matrimonio", nombre: "Partida de matrimonio", grupo: "Partidas" },
  { id: "partida_divorcio", nombre: "Partida de divorcio", grupo: "Partidas" },
  { id: "partida_defuncion", nombre: "Partida de defunción", grupo: "Partidas" },
  { id: "no_registro_partida", nombre: "No registro de partida", grupo: "Partidas" },
  { id: "registro_dui", nombre: "Registro de DUI", grupo: "DUI" },
  { id: "no_registro_dui", nombre: "No registro de DUI", grupo: "DUI" },
  { id: "historico_estado_familiar", nombre: "Registro histórico del estado familiar", grupo: "Otras" },
  { id: "constancia_inexistencia", nombre: "Constancia de inexistencia", grupo: "Otras" },
  { id: "homonimos", nombre: "Certificación de homónimos", grupo: "Otras" },
  { id: "autentica_firma", nombre: "Auténtica de firma", grupo: "Otras" },
  { id: "otra", nombre: "Otra", grupo: "Otras" },
];
export const GRUPOS_CERTIFICACION = ["Partidas", "DUI", "Otras"] as const;

/** Cómo se lee una certificación: el nombre del tipo o, en "Otra", lo que se escribió. */
export function nombreCertificacion(c: Pick<DatosCertificacion, "tipo" | "tipoDetalle">): string {
  if (c.tipo === "otra" && c.tipoDetalle) return c.tipoDetalle;
  return TIPOS_CERTIFICACION.find((t) => t.id === c.tipo)?.nombre ?? c.tipo;
}

// ── Datos ──

export type EstadoCertificacion = "entregada" | "archivada" | "no_recibida" | "anulada";

export const NOMBRE_ESTADO_CERTIFICACION: Record<EstadoCertificacion, string> = {
  entregada: "Por confirmar",
  archivada: "Archivada",
  no_recibida: "No recibida",
  anulada: "Anulada",
};

/** Lo que se captura de cada certificación. */
export interface DatosCertificacion {
  expediente: string;
  paciente: string;
  tipo: string;
  /** Solo con el tipo "otra". */
  tipoDetalle: string;
  /** El que trae impreso, si trae. */
  numero: string;
  observacion: string;
}

export interface UbicacionCertificacion {
  archivero: string;
  activoFijo: string;
  gaveta: number;
  carpeta: string;
}

export type AccionHistorial = "entrega" | "correccion" | "no_recibida" | "nueva_entrega" | "archivo" | "anulacion";

export const NOMBRE_ACCION_HISTORIAL: Record<AccionHistorial, string> = {
  entrega: "Entregada a ESDOMED",
  correccion: "Datos corregidos",
  no_recibida: "Marcada como no recibida",
  nueva_entrega: "Entregada de nuevo",
  archivo: "Recibida y archivada",
  anulacion: "Anulada",
};

export interface PasoHistorial {
  accion: AccionHistorial;
  porNombre: string;
  en: string | null;
  /** El motivo, cuando lo lleva. */
  detalle: string;
}

/** Una anotación de ESDOMED en la bitácora de una archivada. Se agregan; no se cambian ni se borran. */
export interface Comentario {
  texto: string;
  porNombre: string;
  en: string | null;
}

/** Una certificación tal como la recibe la pantalla: sin uids. */
export interface Certificacion extends DatosCertificacion {
  id: string;
  /** YYYY-MM-DD: el día en que se le dio el papel a ESDOMED. */
  fechaEntrega: string;
  estado: EstadoCertificacion;
  entregadaPorNombre: string;
  entregadaEn: string | null;
  recibidaPorNombre: string;
  recibidaEn: string | null;
  ubicacion: UbicacionCertificacion | null;
  /** Por qué no se recibió o por qué se anuló. */
  motivo: string;
  /** Tiene una defunción confirmada en services. */
  fallecido: boolean;
  historial: PasoHistorial[];
  /** La bitácora, del más viejo al más nuevo. Es de ESDOMED: a Trabajo Social le llega vacía. */
  comentarios: Comentario[];
}

// ── Dónde queda ──

/** La carpeta del año en que se entregó, en la misma gaveta de los certificados en resguardo. */
export const carpetaCertificacion = (fechaEntrega: string): string => `HNES-RNPN-${fechaEntrega.slice(0, 4)}`;

export const ubicacionCertificacion = (fechaEntrega: string): UbicacionCertificacion => ({
  ...ARCHIVO_RESGUARDO,
  carpeta: carpetaCertificacion(fechaEntrega),
});

export const textoUbicacion = (u: UbicacionCertificacion): string => `${u.archivero}, gaveta ${u.gaveta}, carpeta ${u.carpeta}`;

/** Hasta cuándo se conserva antes de destruirla: diez años desde la entrega. */
export function conservarHasta(fechaEntrega: string): string {
  if (!esFechaReal(fechaEntrega)) return "";
  const d = new Date(`${fechaEntrega}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + ANIOS_CONSERVACION);
  return d.toISOString().slice(0, 10);
}

/** Días completos entre dos fechas YYYY-MM-DD. */
export const diasEntre = (desde: string, hasta: string): number =>
  Math.round((Date.parse(`${hasta}T12:00:00Z`) - Date.parse(`${desde}T12:00:00Z`)) / 864e5);

/**
 * Días que lleva esperando a ESDOMED. Cuenta desde que se reportó, no desde la
 * entrega: una de hace un mes que se reporta hoy no nace atrasada.
 */
export function diasSinConfirmar(c: Pick<Certificacion, "estado" | "fechaEntrega" | "entregadaEn">, hoy: string): number {
  if (c.estado !== "entregada") return 0;
  return diasEntre(c.entregadaEn ? hoyElSalvador(new Date(c.entregadaEn)) : c.fechaEntrega, hoy);
}

// ── Validación (la misma en el asistente y en la API) ──

const textoSimple = (valor: unknown, max: number): string => String(valor ?? "").replace(/\s+/g, " ").trim().slice(0, max);

export function validarPacienteCertificacion(expediente: unknown, paciente: unknown): Validado<{ expediente: string; paciente: string }> {
  const exp = normalizarExpediente(expediente);
  if (!exp) return { ok: false, error: "Escribe el expediente del paciente." };
  if (!esExpediente(exp)) return { ok: false, error: `Revisa el expediente «${exp.slice(0, 20)}»: va con su año, como 12345-26.` };
  const nombre = validarPaciente(paciente);
  return nombre.ok ? { ok: true, expediente: exp, paciente: nombre.paciente } : nombre;
}

export function validarTipoCertificacion(tipo: unknown, tipoDetalle: unknown): Validado<{ tipo: string; tipoDetalle: string }> {
  const elegido = TIPOS_CERTIFICACION.find((t) => t.id === tipo);
  if (!elegido) return { ok: false, error: "Elige el tipo de certificación." };
  if (elegido.id !== "otra") return { ok: true, tipo: elegido.id, tipoDetalle: "" };
  const detalle = textoSimple(tipoDetalle, DETALLE_MAX);
  return detalle.length < 3 ? { ok: false, error: "Escribe qué certificación es." } : { ok: true, tipo: elegido.id, tipoDetalle: detalle };
}

/** Se reporta lo que ya se entregó, así que no puede ser futura. */
export function validarFechaEntrega(valor: unknown, hoy: string): Validado<{ fechaEntrega: string }> {
  const fecha = String(valor ?? "").trim();
  if (!fecha) return { ok: false, error: "Indica la fecha de entrega." };
  if (!esFechaReal(fecha)) return { ok: false, error: "La fecha de entrega no es válida." };
  if (fecha > hoy) return { ok: false, error: "La fecha de entrega no puede ser posterior a hoy." };
  if (fecha < FECHA_MINIMA_CERTIFICACION) return { ok: false, error: "Revisa el año de la fecha de entrega." };
  return { ok: true, fechaEntrega: fecha };
}

/** Paso del asistente al que corresponde cada dato. */
export type PasoEntrega = 1 | 2 | 3 | 4;
type Entrada<T> = { [K in keyof T]?: unknown };

export type ValidacionCertificacion =
  | { ok: true; datos: DatosCertificacion }
  | { ok: false; error: string; paso: PasoEntrega };

export function validarCertificacion(entrada: Entrada<DatosCertificacion>): ValidacionCertificacion {
  const paciente = validarPacienteCertificacion(entrada.expediente, entrada.paciente);
  if (!paciente.ok) return { ok: false, error: paciente.error, paso: 1 };
  const tipo = validarTipoCertificacion(entrada.tipo, entrada.tipoDetalle);
  if (!tipo.ok) return { ok: false, error: tipo.error, paso: 2 };
  return {
    ok: true,
    datos: {
      expediente: paciente.expediente,
      paciente: paciente.paciente,
      tipo: tipo.tipo,
      tipoDetalle: tipo.tipoDetalle,
      numero: textoSimple(entrada.numero, NUMERO_MAX),
      observacion: textoSimple(entrada.observacion, OBSERVACION_MAX),
    },
  };
}

/** Conserva los saltos de línea: una anotación puede llevar varios renglones. */
export function validarComentario(valor: unknown): Validado<{ texto: string }> {
  const texto = (typeof valor === "string" ? valor : "").replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  if (!texto) return { ok: false, error: "Escribe el comentario." };
  if (texto.length > COMENTARIO_MAX) return { ok: false, error: `El comentario lleva hasta ${COMENTARIO_MAX} letras. Divídelo en dos.` };
  return { ok: true, texto };
}

/** La misma certificación dos veces en una entrega: mismo paciente, tipo y número. */
export const esMismaCertificacion = (a: DatosCertificacion, b: DatosCertificacion): boolean =>
  a.expediente === b.expediente && a.tipo === b.tipo
  && a.tipoDetalle.toLowerCase() === b.tipoDetalle.toLowerCase() && a.numero.toLowerCase() === b.numero.toLowerCase();

export type ValidacionEntrega =
  | { ok: true; fechaEntrega: string; certificaciones: DatosCertificacion[] }
  /** `indice`: cuál de las certificaciones tiene el problema. */
  | { ok: false; error: string; paso: PasoEntrega; indice: number };

/** Valida la entrega completa; si algo falta dice qué, en qué paso y de cuál certificación. */
export function validarEntrega(entrada: { fechaEntrega?: unknown; certificaciones?: unknown }, hoy: string): ValidacionEntrega {
  const lista = Array.isArray(entrada.certificaciones) ? entrada.certificaciones : [];
  if (lista.length === 0) return { ok: false, error: "Agrega al menos una certificación.", paso: 1, indice: 0 };
  if (lista.length > MAX_POR_ENTREGA) {
    return { ok: false, error: `Una entrega lleva hasta ${MAX_POR_ENTREGA} certificaciones. Reporta las demás en otra.`, paso: 4, indice: 0 };
  }
  const certificaciones: DatosCertificacion[] = [];
  for (const [indice, una] of lista.entries()) {
    const valida = validarCertificacion(una && typeof una === "object" ? una : {});
    if (!valida.ok) return { ...valida, indice };
    if (certificaciones.some((c) => esMismaCertificacion(c, valida.datos))) {
      return { ok: false, error: `Repetida en esta entrega: ${nombreCertificacion(valida.datos)} de ${valida.datos.paciente}.`, paso: 4, indice };
    }
    certificaciones.push(valida.datos);
  }
  const fecha = validarFechaEntrega(entrada.fechaEntrega, hoy);
  if (!fecha.ok) return { ok: false, error: fecha.error, paso: 3, indice: 0 };
  return { ok: true, fechaEntrega: fecha.fechaEntrega, certificaciones };
}

// ── Contador del menú ──
//
// La colección no se abre al navegador, así que el globo escucha este documento,
// que el servidor mueve en la misma transacción que cambia una certificación.
// `configuracion` es de lectura pública: solo conteos y horas, nunca nombres.

export const DOC_RESUMEN_CERTIFICACIONES = { coleccion: "configuracion", id: "certificaciones_rnpn" } as const;

export interface ConteoCertificaciones {
  /** Esperan que ESDOMED las confirme. */
  porConfirmar: number;
  /** Esperan que Trabajo Social las corrija o las vuelva a entregar. */
  noRecibidas: number;
}

export function conteoCertificaciones(datos: Record<string, unknown> | null | undefined): ConteoCertificaciones {
  const n = (valor: unknown) => Math.max(0, Math.floor(Number(valor) || 0));
  return { porConfirmar: n(datos?.porConfirmar), noRecibidas: n(datos?.noRecibidas) };
}

export function contarPendientes(lista: readonly Pick<Certificacion, "estado">[]): ConteoCertificaciones {
  return {
    porConfirmar: lista.filter((c) => c.estado === "entregada").length,
    noRecibidas: lista.filter((c) => c.estado === "no_recibida").length,
  };
}

// ── Registro ──

/** Un número busca por expediente o por número de certificación; un texto, en todo lo demás. */
export function coincideCertificacion(c: Certificacion, texto: string): boolean {
  const escrito = texto.replace(/\s+/g, "");
  if (/^\d[\d-]*$/.test(escrito)) {
    return [escrito, normalizarExpediente(escrito)].some((b) => c.expediente.includes(b) || c.numero.includes(b));
  }
  return coincideTexto(texto, [
    c.paciente, c.expediente, nombreCertificacion(c), c.numero, c.observacion, c.entregadaPorNombre, c.recibidaPorNombre, c.ubicacion?.carpeta,
  ]);
}

/** La entrega más reciente primero; el mismo día, la reportada al último. */
export function ordenarCertificaciones<T extends Pick<Certificacion, "fechaEntrega" | "entregadaEn">>(lista: readonly T[]): T[] {
  return [...lista].sort(
    (a, b) => b.fechaEntrega.localeCompare(a.fechaEntrega) || String(b.entregadaEn ?? "").localeCompare(String(a.entregadaEn ?? "")),
  );
}

export function filasExcelCertificaciones(lista: readonly Certificacion[]): Record<string, string>[] {
  return lista.map((c) => ({
    Paciente: c.paciente,
    Expediente: c.expediente,
    Certificación: nombreCertificacion(c),
    Número: c.numero,
    "Fecha de entrega": fechaBajaNumerica(c.fechaEntrega),
    Entregó: c.entregadaPorNombre,
    Estado: NOMBRE_ESTADO_CERTIFICACION[c.estado],
    Recibió: c.recibidaPorNombre,
    "Recibida el": c.recibidaEn ? fechaHoraRegistro(c.recibidaEn) : "",
    Archivero: c.ubicacion?.archivero ?? "",
    Gaveta: c.ubicacion ? String(c.ubicacion.gaveta) : "",
    Carpeta: c.ubicacion?.carpeta ?? "",
    "Conservar hasta": c.estado === "archivada" ? fechaBajaNumerica(conservarHasta(c.fechaEntrega)) : "",
    Fallecido: c.fallecido ? "Sí" : "",
    Observación: c.observacion,
    Motivo: c.motivo,
  }));
}
