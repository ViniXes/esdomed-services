// Formato "CONTROL DE LICENCIA" de RRHH (permisos de hasta cinco días), ya
// lleno con los datos de un permiso de Trámites de personal. Cada permiso sale
// en dos copias lado a lado (Recurso Humanos y Copia Jefatura) y caben dos
// permisos por hoja carta, como en el formulario de Excel de RRHH.
//
// Qué se marca:
//   A.1 con goce   → Con sueldo  + motivo Personal
//   A.2 sin goce   → Sin Sueldo  + motivo Personal
//   A.4 compensat. → Con sueldo  + motivo Compensatorio

import type { CategoriaTramitePersonal, TramitePersonal } from "@/types";
import { toDate } from "@/lib/pacientes/helpers";
import { NOMBRES_MES } from "@/lib/esdomed/plan";

export type MotivoLicencia =
  | "personal"
  | "enfermedad"
  | "compensatorio"
  | "consulta_isss"
  | "paternidad"
  | "enfermedad_pariente"
  | "duelo"
  | "otros";

/** Las casillas de "Por Motivos" en el orden del formato: columna izquierda y derecha. */
export const MOTIVOS_LICENCIA: { izquierda: [MotivoLicencia, string][]; derecha: [MotivoLicencia, string][] } = {
  izquierda: [
    ["personal", "Personal"],
    ["enfermedad", "Enfermedad"],
    ["compensatorio", "Compensatorio"],
    ["consulta_isss", "Consulta al ISSS"],
  ],
  derecha: [
    ["paternidad", "Paternidad"],
    ["enfermedad_pariente", "Enfermedad de Pariente"],
    ["duelo", "Duelo"],
    ["otros", "Otros:"],
  ],
};

const FORMATO_POR_CATEGORIA: Partial<Record<CategoriaTramitePersonal, { conSueldo: boolean; motivo: MotivoLicencia }>> = {
  A1_permiso_con_goce: { conSueldo: true, motivo: "personal" },
  A2_permiso_sin_goce: { conSueldo: false, motivo: "personal" },
  A4_compensatorio: { conSueldo: true, motivo: "compensatorio" },
};

/** Dependencia que va en todos los formatos: el personal de Trámites es de ESDOMED. */
export const DEPENDENCIA_LICENCIA = "ESDOMED";

/**
 * ¿Este trámite admite el formato? Solo los permisos con fechas que siguen
 * vivos: uno rechazado o anulado no se imprime.
 */
export const admiteControlLicencia = (t: Pick<TramitePersonal, "categoria" | "estado" | "fechaInicio" | "fechaFin">): boolean =>
  !!FORMATO_POR_CATEGORIA[t.categoria] &&
  (t.estado === "pendiente" || t.estado === "aprobado") &&
  !!toDate(t.fechaInicio) &&
  !!toDate(t.fechaFin);

/** Pantalla del formato para esos trámites (en el orden dado). */
export const rutaControlLicencia = (ids: string[]) =>
  `/dashboard/mis-tramites/licencia?${new URLSearchParams({ ids: ids.join(",") })}`;

export interface DatosControlLicencia {
  codigo: string;
  dependencia: string;
  nombre: string;
  conSueldo: boolean;
  /** Tiempo total; "-" cuando la parte va vacía, como en el formato de RRHH. */
  dias: string;
  horas: string;
  minutos: string;
  fechaInicio: string; // "14/5/2026"
  horaInicio: string; // "11:00 a. m."
  fechaFin: string;
  horaFin: string;
  motivo: MotivoLicencia;
  emision: string; // "30 de noviembre de 2026"
}

/** "14/5/2026", sin ceros a la izquierda, como lo escribe el Excel de RRHH. */
export const fechaCortaLicencia = (f: Date) => `${f.getDate()}/${f.getMonth() + 1}/${f.getFullYear()}`;

/** "11:00 a. m." / "3:00 p. m." / "12:00 p. m." */
export const horaLicencia = (f: Date) => {
  const h = f.getHours();
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(f.getMinutes()).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`;
};

/** "30 de noviembre de 2026". */
export const fechaLargaLicencia = (f: Date) => `${f.getDate()} de ${NOMBRES_MES[f.getMonth()].toLowerCase()} de ${f.getFullYear()}`;

/**
 * Tiempo total en horas y minutos, como lo llena RRHH (un turno de 24 h va
 * como 24 horas, no como 1 día). Manda `horas` del trámite, que es lo que se
 * aprobó (y lo que ajusta el admin); si falta, la diferencia entre inicio y fin.
 */
export function tiempoTotalLicencia(horas: number | undefined, inicio: Date, fin: Date): { dias: string; horas: string; minutos: string } {
  const totalMin = Math.round(
    typeof horas === "number" && horas > 0 ? horas * 60 : Math.max(0, (fin.getTime() - inicio.getTime()) / 60000),
  );
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return { dias: "-", horas: h ? String(h) : "-", minutos: m ? String(m) : "-" };
}

/** Datos de un formato, o null si el trámite no lo admite. */
export function datosControlLicencia(
  t: TramitePersonal,
  empleado: { nombre: string; codigoMarcacion?: string | null },
  emision: Date,
): DatosControlLicencia | null {
  const formato = FORMATO_POR_CATEGORIA[t.categoria];
  const inicio = toDate(t.fechaInicio);
  const fin = toDate(t.fechaFin);
  if (!formato || !inicio || !fin) return null;
  return {
    codigo: (empleado.codigoMarcacion ?? "").trim().toUpperCase(),
    dependencia: DEPENDENCIA_LICENCIA,
    nombre: empleado.nombre.trim().toLocaleUpperCase("es"),
    conSueldo: formato.conSueldo,
    ...tiempoTotalLicencia(t.horas, inicio, fin),
    fechaInicio: fechaCortaLicencia(inicio),
    horaInicio: horaLicencia(inicio),
    fechaFin: fechaCortaLicencia(fin),
    horaFin: horaLicencia(fin),
    motivo: formato.motivo,
    emision: fechaLargaLicencia(emision),
  };
}
