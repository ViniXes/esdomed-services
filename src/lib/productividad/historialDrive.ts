/**
 * Historial de Drive de la productividad: carpetas, actualizaciones,
 * consentimientos y emergencias digitadas en SIMMOW. Se lleva a mano en
 * Google Sheets; de cada fila solo se usan la fecha (columna A) y el
 * responsable (columna C). Ningún otro dato de la hoja se lee ni se guarda.
 *
 * - Hoja por año: `HOJAS_DRIVE_POR_ANIO`. Un año sin hoja propia usa la del
 *   año anterior más cercano (así 2027 sigue en la de 2026 hasta que se
 *   agregue la suya).
 * - Archivo anual: un documento por pestaña y año en Firestore
 *   (`productividad_drive_archivo/{YYYY}_{hoja}`, 4 por año) con
 *   `scripts/archivar-productividad-drive.mjs`. Guarda los meses cerrados que
 *   trae (`meses`); para esos meses la API lee de ahí y no descarga la hoja.
 *
 * Lógica pura: la usan la API y el script.
 */

export const HOJAS_DRIVE = ["carpetas", "actualizaciones", "consentimientos", "emergenciasSimmow"] as const;
export type HojaDrive = (typeof HOJAS_DRIVE)[number];

export interface HojaDriveAnio {
  spreadsheetId: string;
  gids: Record<HojaDrive, string>;
}

/**
 * Google Sheet de cada año. Para estrenar una hoja nueva (p. ej. 2027): crear el
 * libro con las mismas cuatro pestañas y columnas, compartirlo "cualquiera con el
 * enlace puede ver" y agregar aquí su id y el gid de cada pestaña.
 */
export const HOJAS_DRIVE_POR_ANIO: Record<number, HojaDriveAnio> = {
  2026: {
    spreadsheetId: "1kLr1YSeK5Xk9cGjrlcR2u4CKhgeRS4Z0LnhKp3GHsSk",
    gids: {
      carpetas: "44016251",
      actualizaciones: "0",
      consentimientos: "262490202",
      emergenciasSimmow: "438878166",
    },
  },
};

export const COLECCION_ARCHIVO_DRIVE = "productividad_drive_archivo";

export interface RegistroDrive {
  nombre: string;
  /** ISO. La hora escrita en la hoja se toma como UTC, como siempre lo hizo la API en el servidor. */
  fecha: string;
}

/** Documento de un año y una hoja archivados: por responsable (tal como viene en la hoja), las fechas en ms. */
export interface ArchivoDriveAnio {
  anio: number;
  hoja: HojaDrive;
  /** Meses ("YYYY-MM") que trae el documento: solo esos se leen de aquí. */
  meses: string[];
  porNombre: Record<string, number[]>;
  total: number;
}

export function esHojaDrive(valor: string): valor is HojaDrive {
  return (HOJAS_DRIVE as readonly string[]).includes(valor);
}

export function esMes(valor: string): boolean {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(valor);
}

/** Hoja del año pedido o, si no tiene, la del año anterior más cercano (o la primera que haya). */
export function hojaDriveDelAnio(anio: number, hojas: Record<number, HojaDriveAnio> = HOJAS_DRIVE_POR_ANIO): HojaDriveAnio {
  const anios = Object.keys(hojas).map(Number).sort((a, b) => a - b);
  const elegido = [...anios].reverse().find((a) => a <= anio) ?? anios[0];
  return hojas[elegido];
}

export function csvUrlDrive(anio: number, hoja: HojaDrive): string {
  const { spreadsheetId, gids } = hojaDriveDelAnio(anio);
  return `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gids[hoja]}`;
}

export function idArchivoDrive(anio: number, hoja: HojaDrive): string {
  return `${anio}_${hoja}`;
}

/** "dd/mm/aaaa" con hora opcional (hh:mm o hh:mm:ss) → mes "aaaa-mm" y fecha ISO; null si no calza. */
export function leerFechaSheet(texto: string): { mes: string; fecha: string } | null {
  const match = texto.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (!match) return null;
  const [, d, m, y, h = "0", min = "0", s = "0"] = match;
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(h), Number(min), Number(s));
  const fecha = new Date(ms);
  if (Number.isNaN(ms) || fecha.getUTCDate() !== Number(d) || fecha.getUTCMonth() !== Number(m) - 1) return null;
  return { mes: `${y}-${String(Number(m)).padStart(2, "0")}`, fecha: fecha.toISOString() };
}

/** Filas de la hoja (con encabezado) → registros agrupados por mes. */
export function registrosPorMes(filas: unknown[][]): Map<string, RegistroDrive[]> {
  const porMes = new Map<string, RegistroDrive[]>();
  for (const fila of filas.slice(1)) {
    const leida = leerFechaSheet(String(fila?.[0] ?? ""));
    const nombre = String(fila?.[2] ?? "").trim();
    if (!leida || !nombre) continue;
    const lista = porMes.get(leida.mes) ?? [];
    lista.push({ nombre, fecha: leida.fecha });
    porMes.set(leida.mes, lista);
  }
  return porMes;
}

/** Arma el documento anual con los registros de los meses indicados (los demás se descartan). */
export function aArchivoDrive(anio: number, hoja: HojaDrive, meses: string[], porMes: Map<string, RegistroDrive[]>): ArchivoDriveAnio {
  const porNombre: Record<string, number[]> = {};
  let total = 0;
  for (const mes of meses) {
    for (const r of porMes.get(mes) ?? []) {
      (porNombre[r.nombre] ??= []).push(new Date(r.fecha).getTime());
      total++;
    }
  }
  for (const fechas of Object.values(porNombre)) fechas.sort((a, b) => a - b);
  return { anio, hoja, meses: [...meses].sort(), porNombre, total };
}

/** Registros de un mes del documento anual; null si el documento no trae ese mes. */
export function registrosArchivadosDelMes(archivo: Pick<ArchivoDriveAnio, "porNombre" | "meses">, mes: string): RegistroDrive[] | null {
  if (!archivo.meses?.includes(mes)) return null;
  const registros: RegistroDrive[] = [];
  for (const [nombre, fechas] of Object.entries(archivo.porNombre ?? {})) {
    for (const ms of fechas) {
      const fecha = new Date(ms).toISOString();
      if (fecha.slice(0, 7) === mes) registros.push({ nombre, fecha });
    }
  }
  return registros.sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Primer año con hoja: antes no hay nada que respaldar. */
export const PRIMER_ANIO_DRIVE = Math.min(...Object.keys(HOJAS_DRIVE_POR_ANIO).map(Number));

/** Los 12 meses de un año ya cerrados a la fecha (El Salvador, "YYYY-MM-DD"). */
export function mesesCerradosDelAnio(anio: number, hoySV: string): string[] {
  return Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`).filter((m) => mesCerrado(m, hoySV));
}

/**
 * Año anterior que falta respaldar completo (sus 12 meses), o null. Así el
 * respaldo anual se hace solo con la primera consulta del año nuevo.
 */
export function anioPorRespaldar(hoySV: string, mesesGuardados: string[] | undefined): number | null {
  const anio = Number(hoySV.slice(0, 4)) - 1;
  if (anio < PRIMER_ANIO_DRIVE) return null;
  return (mesesGuardados?.length ?? 0) >= 12 ? null : anio;
}

/** Último día del mes ya pasó (fecha de El Salvador): solo esos meses se archivan. */
export function mesCerrado(mes: string, hoySV: string): boolean {
  return mes < hoySV.slice(0, 7);
}
