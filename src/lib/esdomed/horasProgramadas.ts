// Programación oficial de horas a laborar por mes, de RRHH del HNES: una tabla
// para el personal administrativo y otra para el operativo. El editor del plan
// de trabajo la toma como meta de horas al abrir el mes, para no escribirla a
// mano. Cuando RRHH publique la de otro año, se agrega aquí (y se corre
// `node scripts/test-horas-programadas.mjs`, que la coteja con el calendario).
//
// Sin imports a propósito: la prueba lo transpila suelto.

export interface HorasDelMes {
  administrativo: number;
  operativo: number;
}

// Índice 0 = enero.
const PROGRAMACION: Record<number, { administrativo: readonly number[]; operativo: readonly number[] }> = {
  // "Horas Laborales 2027 - Oficial.pdf": Programación de horas a laborar durante
  // el año 2027, firmada por la jefa de RRHH y con visto bueno de la Dirección.
  // Total del año: 1,912 h administrativo y 2,024 h operativo.
  2027: {
    administrativo: [160, 160, 136, 176, 160, 168, 176, 136, 168, 168, 168, 136],
    operativo: [160, 160, 176, 176, 160, 168, 176, 160, 168, 168, 168, 184],
  },
};

/** Horas oficiales de ese mes (mes 1–12), o null si RRHH aún no publicó ese año. */
export function horasProgramadas(anio: number, mes: number): HorasDelMes | null {
  const tabla = PROGRAMACION[anio];
  if (!tabla || mes < 1 || mes > 12) return null;
  return { administrativo: tabla.administrativo[mes - 1], operativo: tabla.operativo[mes - 1] };
}

export function aniosProgramados(): number[] {
  return Object.keys(PROGRAMACION).map(Number).sort((a, b) => a - b);
}

/**
 * Lo que va en "NÚMERO DE HORAS" del plan impreso y del Excel: la etiqueta que
 * se escribió o, si quedó vacía, las metas del mes ("160 administrativo / 176 operativo").
 */
export function textoNumeroHoras(plan: {
  numeroHoras?: string;
  metaHorasAdmin?: number | "";
  metaHorasOperativas?: number | "";
}): string {
  const etiqueta = plan.numeroHoras?.trim();
  if (etiqueta) return etiqueta;
  const partes = [
    typeof plan.metaHorasAdmin === "number" && plan.metaHorasAdmin > 0 ? `${plan.metaHorasAdmin} administrativo` : null,
    typeof plan.metaHorasOperativas === "number" && plan.metaHorasOperativas > 0 ? `${plan.metaHorasOperativas} operativo` : null,
  ].filter(Boolean);
  return partes.length > 0 ? partes.join(" / ") : "—";
}
