// Unificación de expedientes: a un paciente se le hicieron dos y en el SIS se
// unificaron, así que uno queda y el otro se descarta. Aquí se reporta para
// tener el listado (quién la reportó y cuándo) y para que services avise cuando
// alguien usa el expediente descartado. No mueve el historial de un expediente
// al otro. Lógica pura: sin Firestore ni React.

import { distanciaEdicion } from "@/lib/consultaExterna/nombres";
import { claveTexto, coincideTexto, fechaHoraRegistro } from "@/lib/sisFormato";
import { esFechaReal, fechaBajaNumerica, type Validado } from "@/lib/usuariosSisDeshabilitados";

export const COLECCION_UNIFICACIONES = "unificaciones_expediente";

/** El hospital abrió en 2020: antes de esa fecha es un error al elegir el año. */
export const FECHA_MINIMA_UNIFICACION = "2020-01-01";
export const PACIENTE_MAX = 120;
export const OBSERVACION_MAX = 300;

export type EstadoUnificacion = "vigente" | "anulada";
/** "fecha_generica": nació al marcar "Unificado con…" en Fecha genérica (Consulta Externa). */
export type OrigenUnificacion = "reporte" | "fecha_generica";

/** Lo que se captura al reportar una unificación. */
export interface DatosUnificacion {
  expedienteQueda: string;
  expedienteDescartado: string;
  paciente: string;
  /** YYYY-MM-DD: el día en que se unificó en el SIS. */
  fechaUnificacion: string;
  observacion: string;
}

export interface Unificacion extends DatosUnificacion {
  id: string;
  estado: EstadoUnificacion;
  origen: OrigenUnificacion;
  reportadoPorNombre: string;
  reportadoEn: string | null;
  anuladaPorNombre: string | null;
  anuladaEn: string | null;
  motivoAnulacion: string | null;
  /** Si quien consulta puede anularla (lo decide el servidor). */
  puedeAnular: boolean;
}

/** Lo mínimo para avisar: los dos números y cuándo. */
export interface ParUnificado {
  expedienteQueda: string;
  expedienteDescartado: string;
  fechaUnificacion: string;
}

/** Lo que services sabe de un expediente al escribirlo. */
export interface PacienteDeExpediente {
  expediente: string;
  /** "Apellidos, Nombres"; "" si services no lo conoce. */
  nombre: string;
  dui: string;
  /** YYYY-MM-DD o "". */
  nacimiento: string;
  fuente: string;
  ingresoActivo: { servicio: string; cama: string } | null;
  /** Ya se reportó que este expediente se descartó. */
  descartado: { expedienteQueda: string; fechaUnificacion: string; reportadoPorNombre: string } | null;
}

// ── Expedientes ──

/**
 * "  0123 - 26 " → "123-26"; "1234526" → "12345-26" si termina en un año que
 * pudo tener un expediente (de 2020 a `anioActual`). "15193" se queda igual: le
 * falta el año y no se adivina. Un temporal se escribe junto: "t-60355" → "T60355".
 */
export function normalizarExpediente(valor: unknown, anioActual = new Date().getFullYear()): string {
  let limpio = String(valor ?? "").replace(/\s+/g, "").replace(/[‐-―−]/g, "-").toUpperCase().replace(/^T-(?=\d)/, "T");
  if (/^\d{4,9}$/.test(limpio)) {
    const anio = Number(limpio.slice(-2));
    if (anio >= 20 && anio <= anioActual % 100) limpio = `${limpio.slice(0, -2)}-${limpio.slice(-2)}`;
  }
  return limpio.replace(/^0+(?=\d+-)/, "");
}

/** Forma del SIS: número, guion y los dos dígitos del año. */
export const esExpediente = (expediente: string): boolean => /^\d{1,7}-\d{2}$/.test(expediente);

/** Expediente temporal del SIS: una T y el número, sin año ("T60355"). */
export const esExpedienteTemporal = (expediente: string): boolean => /^T\d{1,9}$/.test(expediente);

/** Lo que se puede unificar: un expediente con su año o uno temporal (pedido del usuario, 2026-12-18). */
export const esExpedienteUnificable = (expediente: string): boolean => esExpediente(expediente) || esExpedienteTemporal(expediente);

export const AYUDA_EXPEDIENTE_UNIFICABLE = "va con su año, como 12345-26, o es temporal, como T60355";

// ── Validación (la misma en el asistente y en la API) ──

export function validarExpedientes(a: unknown, b: unknown): Validado<{ a: string; b: string }> {
  const uno = normalizarExpediente(a);
  const otro = normalizarExpediente(b);
  if (!uno || !otro) return { ok: false, error: "Escribe los dos expedientes del paciente." };
  for (const exp of [uno, otro]) {
    if (!esExpedienteUnificable(exp)) return { ok: false, error: `Revisa el expediente «${exp.slice(0, 20)}»: ${AYUDA_EXPEDIENTE_UNIFICABLE}.` };
  }
  if (uno === otro) return { ok: false, error: "Es el mismo expediente dos veces." };
  return { ok: true, a: uno, b: otro };
}

const textoSimple = (valor: unknown): string => String(valor ?? "").replace(/\s+/g, " ").trim();

/** El nombre puede venir del SIS tal cual ("No Identificado 3"), así que admite números y signos comunes. */
export function validarPaciente(valor: unknown): Validado<{ paciente: string }> {
  const paciente = textoSimple(valor).slice(0, PACIENTE_MAX);
  if (!paciente) return { ok: false, error: "Escribe el nombre del paciente." };
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N}\s,.'’()/-]*$/u.test(paciente)) return { ok: false, error: "Revisa el nombre: tiene un signo que no corresponde." };
  if (paciente.split(/[\s,]+/).filter((p) => /\p{L}{2}/u.test(p)).length < 2) {
    return { ok: false, error: "Escribe el nombre completo, con nombres y apellidos." };
  }
  return { ok: true, paciente };
}

/** Se reporta lo que ya se unificó en el SIS, así que no puede ser futura. */
export function validarFechaUnificacion(valor: unknown, hoy: string): Validado<{ fechaUnificacion: string }> {
  const fecha = String(valor ?? "").trim();
  if (!fecha) return { ok: false, error: "Indica la fecha de la unificación." };
  if (!esFechaReal(fecha)) return { ok: false, error: "La fecha de la unificación no es válida." };
  if (fecha > hoy) return { ok: false, error: "La fecha de la unificación no puede ser posterior a hoy." };
  if (fecha < FECHA_MINIMA_UNIFICACION) return { ok: false, error: "Revisa el año de la fecha de la unificación." };
  return { ok: true, fechaUnificacion: fecha };
}

/** Paso del asistente al que corresponde cada dato. */
export type PasoUnificacion = 1 | 2 | 3;

export type ValidacionUnificacion =
  | { ok: true; datos: DatosUnificacion }
  | { ok: false; error: string; paso: PasoUnificacion };

/** Valida la unificación completa; si falta algo dice qué y en qué paso. */
export function validarUnificacion(
  entrada: { [K in keyof DatosUnificacion]?: unknown },
  hoy: string,
): ValidacionUnificacion {
  const exps = validarExpedientes(entrada.expedienteQueda, entrada.expedienteDescartado);
  if (!exps.ok) return { ok: false, error: exps.error, paso: 1 };
  const paciente = validarPaciente(entrada.paciente);
  if (!paciente.ok) return { ok: false, error: paciente.error, paso: 2 };
  const fecha = validarFechaUnificacion(entrada.fechaUnificacion, hoy);
  if (!fecha.ok) return { ok: false, error: fecha.error, paso: 3 };
  return {
    ok: true,
    datos: {
      expedienteQueda: exps.a,
      expedienteDescartado: exps.b,
      paciente: paciente.paciente,
      fechaUnificacion: fecha.fechaUnificacion,
      observacion: textoSimple(entrada.observacion).slice(0, OBSERVACION_MAX),
    },
  };
}

// ── ¿De verdad es el mismo paciente? (solo avisa, no bloquea) ──

const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y"]);
const palabrasDelNombre = (nombre: string): string[] =>
  claveTexto(nombre).split(" ").filter((p) => p.length > 1 && !PARTICULAS.has(p));

/**
 * Más de la mitad de las palabras del nombre más corto están en el otro, en
 * cualquier orden y con una letra de diferencia. Sin uno de los dos nombres no
 * hay con qué comparar y no se avisa.
 */
export function nombresParecidos(a: string, b: string): boolean {
  const [corto, largo] = [palabrasDelNombre(a), palabrasDelNombre(b)].sort((x, y) => x.length - y.length);
  if (corto.length === 0) return true;
  const libres = [...largo];
  let iguales = 0;
  for (const p of corto) {
    const i = libres.findIndex((q) => p === q || (Math.min(p.length, q.length) >= 4 && distanciaEdicion(p, q, 1) <= 1));
    if (i < 0) continue;
    libres.splice(i, 1);
    iguales += 1;
  }
  return iguales > corto.length / 2;
}

const digitosDui = (dui: string): string => {
  const digitos = dui.replace(/\D/g, "");
  return digitos.length === 9 ? digitos : "";
};

type Identidad = Pick<PacienteDeExpediente, "nombre" | "dui">;

/** Señales de que los dos expedientes son de personas distintas. */
export function senalesDeOtraPersona(a: Identidad | null, b: Identidad | null): string[] {
  if (!a || !b) return [];
  const senales: string[] = [];
  if (!nombresParecidos(a.nombre, b.nombre)) senales.push("Los nombres no se parecen.");
  const duiA = digitosDui(a.dui);
  const duiB = digitosDui(b.dui);
  if (duiA && duiB && duiA !== duiB) senales.push("Los DUI son distintos.");
  return senales;
}

// ── Avisos: de un expediente a los demás del mismo paciente ──

/** Los otros expedientes del mismo paciente, también por unificaciones encadenadas (A → B → C). */
export function expedientesRelacionados(expediente: string, pares: readonly ParUnificado[]): string[] {
  const vistos = new Set([expediente]);
  // El Set crece mientras se recorre: cada expediente nuevo también se revisa.
  for (const actual of vistos) {
    for (const p of pares) {
      if (p.expedienteQueda === actual) vistos.add(p.expedienteDescartado);
      if (p.expedienteDescartado === actual) vistos.add(p.expedienteQueda);
    }
  }
  vistos.delete(expediente);
  return [...vistos];
}

export type AvisoUnificacion =
  /** Se descartó: hay que usar `vigente` (el último, si hubo varias seguidas). */
  | { tipo: "descartado"; vigente: string; fechaUnificacion: string }
  /** Es el que quedó: lo registrado con los otros se consulta aparte. */
  | { tipo: "queda"; descartados: string[] };

export function avisoDeUnificacion(expediente: string, pares: readonly ParUnificado[]): AvisoUnificacion | null {
  const propia = pares.find((p) => p.expedienteDescartado === expediente);
  if (!propia) {
    const descartados = expedientesRelacionados(expediente, pares);
    return descartados.length > 0 ? { tipo: "queda", descartados } : null;
  }
  let vigente = propia.expedienteQueda;
  const vistos = new Set([expediente, vigente]);
  for (;;) {
    const siguiente = pares.find((p) => p.expedienteDescartado === vigente)?.expedienteQueda;
    if (!siguiente || vistos.has(siguiente)) break;
    vigente = siguiente;
    vistos.add(siguiente);
  }
  return { tipo: "descartado", vigente, fechaUnificacion: propia.fechaUnificacion };
}

// ── Listado ──

export type PeriodoUnificaciones = "30d" | "anio" | "todas" | "rango";

export interface RangoFechas {
  /** YYYY-MM-DD o "" (sin límite). */
  desde: string;
  hasta: string;
}

/** Las fechas que abarca cada opción del filtro. */
export function rangoDelPeriodo(periodo: PeriodoUnificaciones, hoy: string, rango: RangoFechas): RangoFechas {
  if (periodo === "todas") return { desde: "", hasta: "" };
  if (periodo === "rango") return rango;
  if (periodo === "anio") return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy };
  const d = new Date(`${hoy}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 29);
  return { desde: d.toISOString().slice(0, 10), hasta: hoy };
}

/** Fechas recibidas por la API: vacías o reales y en orden. */
export function validarRango(desde: unknown, hasta: unknown): RangoFechas | null {
  const rango = { desde: String(desde ?? ""), hasta: String(hasta ?? "") };
  for (const fecha of [rango.desde, rango.hasta]) if (fecha && !esFechaReal(fecha)) return null;
  if (rango.desde && rango.hasta && rango.desde > rango.hasta) return null;
  return rango;
}

/** Un número busca en los dos expedientes; un texto, en el paciente, quien reportó y la observación. */
export function coincideUnificacion(u: Unificacion, texto: string): boolean {
  const escrito = texto.replace(/\s+/g, "");
  if (/^\d[\d-]*$/.test(escrito)) {
    // Tal cual ("1226" mientras se escribe 12261-26) o con su guion ("1234526").
    const buscados = [escrito, normalizarExpediente(escrito)];
    return [u.expedienteQueda, u.expedienteDescartado].some((e) => buscados.some((b) => e.includes(b)));
  }
  return coincideTexto(texto, [u.paciente, u.expedienteQueda, u.expedienteDescartado, u.reportadoPorNombre, u.observacion]);
}

/** La unificación más reciente primero; el mismo día, la reportada al último. */
export function ordenarUnificaciones<T extends Pick<Unificacion, "fechaUnificacion" | "reportadoEn">>(lista: T[]): T[] {
  return [...lista].sort(
    (a, b) => b.fechaUnificacion.localeCompare(a.fechaUnificacion) || String(b.reportadoEn ?? "").localeCompare(String(a.reportadoEn ?? "")),
  );
}

export function contarUnificaciones(lista: Pick<Unificacion, "estado">[]): { vigentes: number; anuladas: number } {
  const anuladas = lista.filter((u) => u.estado === "anulada").length;
  return { vigentes: lista.length - anuladas, anuladas };
}

/** Filas del Excel: el informe completo, con los mismos datos del listado. */
export function filasExcelUnificaciones(lista: Unificacion[]): Record<string, string>[] {
  return lista.map((u) => ({
    Paciente: u.paciente,
    "Expediente que queda": u.expedienteQueda,
    "Expediente descartado": u.expedienteDescartado,
    "Fecha de unificación": fechaBajaNumerica(u.fechaUnificacion),
    Observación: u.observacion,
    "Reportado por": u.reportadoPorNombre,
    "Reportado el": fechaHoraRegistro(u.reportadoEn),
    "Registrado desde": u.origen === "fecha_generica" ? "Fecha genérica (Consulta Externa)" : "Unificación de expedientes",
    Estado: u.estado === "anulada" ? "Anulada" : "Vigente",
    "Anulada por": u.anuladaPorNombre ?? "",
    "Anulada el": u.anuladaEn ? fechaHoraRegistro(u.anuladaEn) : "",
    "Motivo de anulación": u.motivoAnulacion ?? "",
  }));
}
