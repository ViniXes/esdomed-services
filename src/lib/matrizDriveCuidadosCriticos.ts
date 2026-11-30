// Matriz mensual de UCI / UCIN que el admin copia a la hoja de Drive
// "EL SALVADOR Base Indicadores", pestaña "Datos 2026". El orden y los números
// de fila son los de esa hoja (bloque "UCI Adulto"): si allá se insertan filas,
// se corrigen aquí.
import type { FichaCuidadosCriticos } from "@/types";
import { conteosMensuales } from "@/lib/indicadoresCuidadosCriticos";

export type UnidadMatrizDrive = "uci" | "ucin";

export interface FilaMatrizDrive {
  /** Número de fila en la hoja de Drive (bloque UCI Adulto). */
  fila: number;
  descriptor: string;
  /** Enero a diciembre. */
  valores: number[];
}

type Conteos = ReturnType<typeof conteosMensuales>;

interface DefinicionFila {
  fila: number;
  descriptor: (unidad: string) => string;
  valor: (conteos: Conteos) => number;
}

// Dos bloques porque en la hoja no son filas seguidas: cada uno se pega aparte.
const BLOQUES: DefinicionFila[][] = [
  [
    { fila: 83, descriptor: u => `Total reingresos a ${u} ≤ 72 hrs`, valor: c => c.reingresos },
    { fila: 84, descriptor: u => `Total de pacientes ingresados en ${u}`, valor: c => c.totalIngresos },
    { fila: 85, descriptor: u => `Total de egresos de ${u} con diagnóstico úlcera por presión`, valor: c => c.egresosConUlcera },
    { fila: 86, descriptor: () => "Total de pacientes re-intubados dentro de las 48 horas después de la extubación", valor: c => c.reintubados },
    { fila: 87, descriptor: () => "Total de pacientes extubados", valor: c => c.extubados },
    { fila: 88, descriptor: u => `Total de pacientes críticos evaluados con alguna escala de severidad al ingreso en ${u}`, valor: c => c.pacientesEscala },
    { fila: 89, descriptor: u => `Total de pacientes con extubación accidental en ${u}`, valor: c => c.extubacionAccidental },
    { fila: 90, descriptor: () => "Total de pacientes con VM (intubados)", valor: c => c.pacientesVm },
    { fila: 91, descriptor: () => "Total de pacientes con complicaciones pleuro/pulmonares producidos por CVC o VM", valor: c => c.complicacionesCvcOVm },
    { fila: 92, descriptor: () => "Total de pacientes con CVC o VM", valor: c => c.pacientesCvcOVm },
    { fila: 93, descriptor: u => `Total de pacientes que ameritan ingreso a ${u} y no fueron admitidos oportunamente`, valor: c => c.noAdmitidos },
    { fila: 94, descriptor: u => `Total de pacientes ingresados + no admitidos a ${u}`, valor: c => c.totalIngresos + c.noAdmitidos },
  ],
  [
    { fila: 145, descriptor: () => "N° de episodios de Neumonía Asociada a Ventilación Mecánica", valor: c => c.episodiosNavm },
    { fila: 146, descriptor: () => "Total de días de ventilación mecánica invasiva", valor: c => c.diasVmi },
  ],
];

/** `servicio` = "todos" suma todas las unidades del tipo; UCI y UCIN nunca se mezclan. */
export function calcularMatrizDrive(
  fichas: FichaCuidadosCriticos[],
  { anio, unidad, servicio }: { anio: number; unidad: UnidadMatrizDrive; servicio: string },
): FilaMatrizDrive[][] {
  const meses = Array.from({ length: 12 }, (_, indice) => conteosMensuales(fichas, {
    anio, mes: indice + 1, servicio, tipo: unidad, camasAsignadas: 0,
  }));
  return BLOQUES.map(bloque => bloque.map(definicion => ({
    fila: definicion.fila,
    descriptor: definicion.descriptor(unidad.toUpperCase()),
    valores: meses.map(definicion.valor),
  })));
}

/** Columna de la hoja para un mes (1 = enero = D). */
export function columnaDrive(mes: number) {
  return String.fromCharCode("D".charCodeAt(0) + mes - 1);
}

/** Texto tabulado de los meses `desde`–`hasta`, listo para pegar en una hoja de cálculo. */
export function textoParaPegar(filas: FilaMatrizDrive[], desde: number, hasta: number) {
  return filas.map(fila => fila.valores.slice(desde - 1, hasta).join("\t")).join("\n");
}
