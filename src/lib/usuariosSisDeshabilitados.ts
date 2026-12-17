// Usuarios del SIS deshabilitados: el personal al que ESDOMED le dio de baja el
// usuario en el SIS. Quien gestiona el SIS (admin y asistente ESDOMED) reporta
// cada baja y DIMES la consulta. Lógica pura: sin Firestore ni React.
//
// Cada baja lleva dos fechas, que no tienen por qué coincidir: la de Recursos
// Humanos (desde cuándo la persona ya no está en la institución) y la del SIS
// (el día en que su usuario quedó deshabilitado).

import { claveTexto, coincideTexto, fechaHoraRegistro } from "@/lib/sisFormato";
import { CARGOS_USUARIO_SIS, normalizarNombrePersona } from "@/lib/solicitudesUsuarioSis";

export const COLECCION_BAJAS_SIS = "usuarios_sis_deshabilitados";

/** La tabla trae a lo más estas bajas, de la más reciente a la más vieja. */
export const MAX_BAJAS_SIS = 500;
/** Antes de esta fecha el hospital no tenía usuarios del SIS que dar de baja. */
export const FECHA_MINIMA_BAJA_SIS = "2020-01-01";
export const NOMBRE_BAJA_MAX = 120;
export const MOTIVO_ANULACION_MIN = 10;
export const MOTIVO_ANULACION_MAX = 300;

export type EstadoBajaSis = "vigente" | "anulada";

export interface BajaSis {
  id: string;
  nombre: string;
  /** Valor del catálogo de tipos de usuario del SIS. */
  tipoUsuario: string;
  /** Cómo se llamaba el tipo al reportar, por si el catálogo cambia. */
  tipoUsuarioEtiqueta: string;
  /** YYYY-MM-DD: la baja de la persona según Recursos Humanos. "" si el registro no la trae. */
  fechaBajaRrhh: string;
  /** YYYY-MM-DD: el día en que quedó deshabilitado en el SIS. */
  fechaBaja: string;
  estado: EstadoBajaSis;
  reportadoPorNombre: string;
  reportadoEn: string | null;
  anuladaPorNombre: string | null;
  anuladaEn: string | null;
  motivoAnulacion: string | null;
}

/** Lo que se captura al reportar una baja. */
export interface DatosBajaSis {
  nombre: string;
  tipoUsuario: string;
  tipoUsuarioEtiqueta: string;
  fechaBajaRrhh: string;
  fechaBaja: string;
}

// ── Catálogo ──

/** Los tipos de usuario son los mismos de la solicitud de usuario SIS. */
export const TIPOS_USUARIO_SIS: readonly { value: string; label: string }[] = CARGOS_USUARIO_SIS;

/** Nombre del tipo de usuario; si el catálogo ya no lo trae, el que se guardó. */
export function etiquetaTipoUsuario(valor: string, guardada = ""): string {
  return TIPOS_USUARIO_SIS.find((t) => t.value === valor)?.label || guardada || valor;
}

// ── Fechas ──

/** El día anterior a una fecha YYYY-MM-DD. */
export function diaAnterior(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Hasta cuándo puede caer la baja de RRHH: un año después de hoy. RRHH a veces
 * la avisa por adelantado ("a partir del 1 de enero"), así que no se exige que
 * ya haya pasado; más de un año adelante es un error al elegir el año.
 */
export function fechaMaximaBajaRrhh(hoy: string): string {
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

export function esFechaReal(iso: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return false;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "2026-11-28" → "28 nov 2026". */
export function fechaBajaTexto(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  if (!m) return "—";
  return `${Number(m[3])} ${MESES[Number(m[2]) - 1] ?? ""} ${m[1]}`;
}

/** "2026-11-28" → "28/11/2026" (para Excel). */
export function fechaBajaNumerica(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

// ── Texto ──

function textoSimple(valor: unknown, max: number): string {
  return String(valor ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

// ── Validación (la misma en el asistente y en la API) ──

export type Validado<T> = ({ ok: true } & T) | { ok: false; error: string };

export function validarNombreBaja(valor: unknown): Validado<{ nombre: string }> {
  const texto = textoSimple(valor, NOMBRE_BAJA_MAX);
  if (!texto) return { ok: false, error: "Escribe el nombre completo del empleado." };
  if (!/^\p{L}[\p{L}\s'.-]*$/u.test(texto)) return { ok: false, error: "El nombre solo lleva letras." };
  const palabras = texto.split(/[\s'.-]+/u).filter((p) => p.length > 1);
  if (texto.length < 5 || palabras.length < 2) {
    return { ok: false, error: "Escribe el nombre completo, con nombres y apellidos." };
  }
  return { ok: true, nombre: normalizarNombrePersona(texto) };
}

export function validarTipoBaja(valor: unknown): Validado<{ tipoUsuario: string; tipoUsuarioEtiqueta: string }> {
  const tipo = TIPOS_USUARIO_SIS.find((t) => t.value === String(valor ?? ""));
  if (!tipo) return { ok: false, error: "Elige el tipo de usuario." };
  return { ok: true, tipoUsuario: tipo.value, tipoUsuarioEtiqueta: tipo.label };
}

/** La baja según RRHH. Puede ser anterior, igual o posterior a la del SIS. */
export function validarFechaBajaRrhh(valor: unknown, hoy: string): Validado<{ fechaBajaRrhh: string }> {
  const fecha = String(valor ?? "").trim();
  if (!fecha) return { ok: false, error: "Indica la fecha de baja según RRHH." };
  if (!esFechaReal(fecha)) return { ok: false, error: "La fecha de baja según RRHH no es válida." };
  if (fecha < FECHA_MINIMA_BAJA_SIS || fecha > fechaMaximaBajaRrhh(hoy)) {
    return { ok: false, error: "Revisa el año de la fecha de baja según RRHH." };
  }
  return { ok: true, fechaBajaRrhh: fecha };
}

/** La baja del SIS: se reporta lo que ya se hizo, así que no puede ser futura. */
export function validarFechaBaja(valor: unknown, hoy: string): Validado<{ fechaBaja: string }> {
  const fecha = String(valor ?? "").trim();
  if (!fecha) return { ok: false, error: "Indica la fecha de baja del SIS." };
  if (!esFechaReal(fecha)) return { ok: false, error: "La fecha de baja del SIS no es válida." };
  if (fecha > hoy) return { ok: false, error: "La fecha de baja del SIS no puede ser posterior a hoy." };
  if (fecha < FECHA_MINIMA_BAJA_SIS) return { ok: false, error: "Revisa el año de la fecha de baja del SIS." };
  return { ok: true, fechaBaja: fecha };
}

/** Paso del asistente al que corresponde cada dato. */
export type PasoBajaSis = 1 | 2 | 3;

export type ValidacionBajaSis =
  | { ok: true; datos: DatosBajaSis }
  | { ok: false; error: string; paso: PasoBajaSis };

/** Valida la baja completa; si falta algo dice qué y en qué paso. */
export function validarBaja(
  entrada: { nombre?: unknown; tipoUsuario?: unknown; fechaBajaRrhh?: unknown; fechaBaja?: unknown },
  hoy: string,
): ValidacionBajaSis {
  const nombre = validarNombreBaja(entrada.nombre);
  if (!nombre.ok) return { ok: false, error: nombre.error, paso: 1 };
  const tipo = validarTipoBaja(entrada.tipoUsuario);
  if (!tipo.ok) return { ok: false, error: tipo.error, paso: 2 };
  // Las dos fechas se piden en el mismo paso, en este orden.
  const rrhh = validarFechaBajaRrhh(entrada.fechaBajaRrhh, hoy);
  if (!rrhh.ok) return { ok: false, error: rrhh.error, paso: 3 };
  const fecha = validarFechaBaja(entrada.fechaBaja, hoy);
  if (!fecha.ok) return { ok: false, error: fecha.error, paso: 3 };
  return {
    ok: true,
    datos: {
      nombre: nombre.nombre,
      tipoUsuario: tipo.tipoUsuario,
      tipoUsuarioEtiqueta: tipo.tipoUsuarioEtiqueta,
      fechaBajaRrhh: rrhh.fechaBajaRrhh,
      fechaBaja: fecha.fechaBaja,
    },
  };
}

export function validarMotivoAnulacion(valor: unknown): Validado<{ motivo: string }> {
  const motivo = textoSimple(valor, MOTIVO_ANULACION_MAX);
  if (motivo.length < MOTIVO_ANULACION_MIN) {
    return { ok: false, error: "Escribe el motivo de la anulación." };
  }
  return { ok: true, motivo };
}

// ── Lista ──

/** La misma baja: la misma persona (sin tildes ni mayúsculas) y el mismo día de baja en el SIS. */
export function esMismaBaja(
  a: { nombre: string; fechaBaja: string },
  b: { nombre: string; fechaBaja: string },
): boolean {
  return a.fechaBaja === b.fechaBaja && claveTexto(a.nombre) === claveTexto(b.nombre);
}

/** Cada palabra escrita debe estar en el nombre, el tipo de usuario o quien reportó. */
export function coincideBaja(baja: BajaSis, texto: string): boolean {
  return coincideTexto(texto, [baja.nombre, etiquetaTipoUsuario(baja.tipoUsuario, baja.tipoUsuarioEtiqueta), baja.reportadoPorNombre]);
}

export interface FiltroBajasSis {
  texto: string;
  /** Valor del catálogo, o "" para todos. */
  tipo: string;
}

export function filtrarBajas(lista: BajaSis[], filtro: FiltroBajasSis): BajaSis[] {
  return lista.filter((b) => (!filtro.tipo || b.tipoUsuario === filtro.tipo) && coincideBaja(b, filtro.texto));
}

/** La baja del SIS más reciente primero; el mismo día, la reportada al último. */
export function ordenarBajas(lista: BajaSis[]): BajaSis[] {
  return [...lista].sort(
    (a, b) => b.fechaBaja.localeCompare(a.fechaBaja) || String(b.reportadoEn ?? "").localeCompare(String(a.reportadoEn ?? "")),
  );
}

/** Tipos de usuario que aparecen en la lista, para el filtro. */
export function tiposPresentes(lista: BajaSis[]): { value: string; label: string }[] {
  const vistos = new Map<string, string>();
  for (const b of lista) {
    if (!vistos.has(b.tipoUsuario)) vistos.set(b.tipoUsuario, etiquetaTipoUsuario(b.tipoUsuario, b.tipoUsuarioEtiqueta));
  }
  return [...vistos].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "es"));
}

export function contarBajas(lista: BajaSis[]): { vigentes: number; anuladas: number } {
  const anuladas = lista.filter((b) => b.estado === "anulada").length;
  return { vigentes: lista.length - anuladas, anuladas };
}

/** Filas del Excel, con los mismos datos de la tabla. */
export function filasExcelBajas(lista: BajaSis[]): Record<string, string>[] {
  return lista.map((b) => ({
    Empleado: b.nombre,
    "Tipo de usuario": etiquetaTipoUsuario(b.tipoUsuario, b.tipoUsuarioEtiqueta),
    "Fecha de baja según RRHH": fechaBajaNumerica(b.fechaBajaRrhh),
    "Fecha de baja del SIS": fechaBajaNumerica(b.fechaBaja),
    "Reportado por": b.reportadoPorNombre,
    "Reportado el": fechaHoraRegistro(b.reportadoEn),
    Estado: b.estado === "anulada" ? "Anulada" : "Vigente",
    "Anulada por": b.anuladaPorNombre ?? "",
    "Anulada el": b.anuladaEn ? fechaHoraRegistro(b.anuladaEn) : "",
    "Motivo de anulación": b.motivoAnulacion ?? "",
  }));
}
