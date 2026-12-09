import type { FilaPlanTrabajo, PlanTrabajo, VacacionProgramada } from "@/types";
import { normalizarCodigoMarcacion } from "@/lib/esdomed/catalogo-plan";

// Lo que cada persona recibe del plan de trabajo: SOLO lo suyo. El plan del mes
// es un documento con las filas de todos y una regla de Firestore no puede
// filtrar dentro de un arreglo, así que el navegador de quien no es admin nunca
// lo lee: se lo pide a /api/esdomed/mi-horario, que usa estas funciones para
// recortarlo en el servidor. Lógica pura, sin Firebase.

/** El plan tal como lo usan las pantallas: con todas las filas (admin) o solo la propia. */
export type PlanDelMes = Pick<PlanTrabajo, "periodo" | "anio" | "mes" | "filas">;

export interface PersonaHorario {
  uid: string;
  codigoMarcacion?: string;
}

/** Tope de meses por consulta (lo más largo es el formato de licencia de varios trámites). */
export const MAX_PERIODOS_HORARIO = 24;
export const MAX_ANIOS_VACACIONES = 3;

const PERIODO = /^20\d{2}-(0[1-9]|1[0-2])$/;
const ANIO = /^20\d{2}$/;

const lista = (valor: string | null): string[] => [
  ...new Set((valor ?? "").split(",").map((v) => v.trim()).filter(Boolean)),
];

/** "2026-12,2027-01" → periodos sin repetir; null si alguno no es un mes o son demasiados. */
export function leerPeriodos(valor: string | null): string[] | null {
  const periodos = lista(valor);
  return periodos.length <= MAX_PERIODOS_HORARIO && periodos.every((p) => PERIODO.test(p)) ? periodos : null;
}

/** "2026,2027" → años sin repetir; null si alguno no es un año o son demasiados. */
export function leerAnios(valor: string | null): number[] | null {
  const anios = lista(valor);
  return anios.length <= MAX_ANIOS_VACACIONES && anios.every((a) => ANIO.test(a)) ? anios.map(Number) : null;
}

/**
 * La persona de una fila: por uid; el código de marcación solo sirve de respaldo
 * para filas sin usuario vinculado. Una fila con el uid de OTRA persona nunca es
 * propia, aunque el código coincida por un error de digitación.
 */
export function esPropia(
  registro: { uid?: string; codigoMarcacion?: string },
  persona: PersonaHorario,
): boolean {
  if (registro.uid) return registro.uid === persona.uid;
  const codigo = normalizarCodigoMarcacion(persona.codigoMarcacion);
  return codigo !== "" && normalizarCodigoMarcacion(registro.codigoMarcacion) === codigo;
}

/**
 * El plan con la fila propia y nada más. Se arma campo por campo a propósito: lo
 * que se agregue mañana al plan (o a la fila) no sale de aquí sin decidirlo. No
 * van `quitados` (nombres de otras personas) ni las observaciones de la jefatura.
 */
export function planPropio(plan: PlanDelMes, persona: PersonaHorario): PlanDelMes {
  const fila = (plan.filas ?? []).find((f) => esPropia(f, persona));
  return {
    periodo: plan.periodo,
    anio: plan.anio,
    mes: plan.mes,
    filas: fila ? [filaParaSuDuenio(fila)] : [],
  };
}

function filaParaSuDuenio(f: FilaPlanTrabajo): FilaPlanTrabajo {
  return {
    ...(f.uid ? { uid: f.uid } : {}),
    codigoMarcacion: f.codigoMarcacion ?? "",
    nombre: f.nombre ?? "",
    puesto: f.puesto ?? "",
    ...(f.tipoJornada ? { tipoJornada: f.tipoJornada } : {}),
    ...(f.grupo ? { grupo: f.grupo } : {}),
    asignaciones: f.asignaciones ?? [],
    ...(f.permisos?.length ? { permisos: f.permisos } : {}),
  };
}

export const vacacionesPropias = (
  asignaciones: VacacionProgramada[] | undefined,
  persona: PersonaHorario,
): VacacionProgramada[] => (asignaciones ?? []).filter((v) => esPropia(v, persona));

/** Respuesta de GET /api/esdomed/mi-horario. */
export interface RespuestaMiHorario {
  /** null = ese mes no tiene plan; sin filas = la persona no está en él. */
  planes: Record<string, PlanDelMes | null>;
  vacaciones: Record<string, VacacionProgramada[]>;
}
