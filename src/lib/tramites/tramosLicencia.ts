// Tramos de un permiso para el formato de Control de Licencia.
//
// Un permiso de varios turnos se guarda como un solo rango (inicio–fin) y el
// total de horas. Si en medio hay días sin turno (el fin de semana de un
// administrativo, el descanso entre turnos de un operativo), RRHH lee el rango
// entero: "del 17 al 23" parecen 7 días aunque sean 5. Por eso el formato se
// imprime por tramos de días seguidos, uno por control: 17–18 y 21–23.
//
// Los días salen del plan de trabajo, así que sirve también para solicitudes
// ya enviadas: si ya está aprobado, el turno que cubría cada día queda en
// `fila.permisos`; si está pendiente, es el que el plan tiene asignado ese día.

import type { FilaPlanTrabajo, TramitePersonal } from "@/types";
import { getHorario, type Horario } from "@/lib/esdomed/horarios";
import { esPermisoDeUnTurno, fechasDelPermiso, minutosDeEtiqueta, periodoDeFecha } from "@/lib/esdomed/permisos-plan";
import { toDate } from "@/lib/pacientes/helpers";

export interface TramoLicencia {
  inicio: Date;
  fin: Date;
  horas: number;
}

const MS_HORA = 60 * 60 * 1000;

/** Turno que el permiso cubre ese día: el registrado al aplicarlo o, si aún no, el del plan. */
function turnoDelDia(fila: FilaPlanTrabajo, dia: number, tramiteId: string): { horario: Horario; horas: number } | null {
  const aplicado = fila.permisos?.find((p) => p.tramiteId === tramiteId && p.dia === dia);
  const horario = getHorario(aplicado ? aplicado.codigoTurno : fila.asignaciones[dia - 1]);
  if (!horario) return null;
  return { horario, horas: aplicado ? aplicado.horas : horario.horas };
}

/** Inicio y fin de un turno en una fecha "YYYY-MM-DD" (el que amanece termina al día siguiente). */
function horarioEnFecha(fecha: string, h: Horario): { inicio: Date; fin: Date } | null {
  const entrada = minutosDeEtiqueta(h.entrada);
  const salida = minutosDeEtiqueta(h.salida);
  if (entrada === null || salida === null) return null;
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const inicio = new Date(anio, mes - 1, dia, Math.floor(entrada / 60), entrada % 60);
  const fin = new Date(anio, mes - 1, dia + (salida <= entrada ? 1 : 0), Math.floor(salida / 60), salida % 60);
  return { inicio, fin };
}

const diaSiguiente = (fecha: string) => {
  const [anio, mes, dia] = fecha.split("-").map(Number);
  const d = new Date(anio, mes - 1, dia + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Tramos de días seguidos que cubre el permiso, o null si va en un solo
 * control: un solo turno, un solo tramo, o no se puede saber con certeza (sin
 * plan, sin fila, o las horas de los turnos no suman las del trámite, p. ej.
 * porque se pidió a mano o el plan cambió). En ese caso se imprime el rango tal cual.
 *
 * `filas` es la fila del empleado en el plan de cada periodo "YYYY-MM" que toca el permiso.
 */
export function tramosDelPermiso(
  t: Pick<TramitePersonal, "id" | "fechaInicio" | "fechaFin" | "horas">,
  filas: Record<string, FilaPlanTrabajo | undefined>,
): TramoLicencia[] | null {
  const inicioPermiso = toDate(t.fechaInicio);
  const finPermiso = toDate(t.fechaFin);
  if (!t.id || !inicioPermiso || !finPermiso || esPermisoDeUnTurno(t)) return null;

  // Días con turno dentro del rango. Un turno cuenta si empieza dentro del
  // permiso: el día siguiente al último turno que amanece puede tener otro que
  // no forma parte del permiso.
  const dias: { fecha: string; inicio: Date; fin: Date; horas: number }[] = [];
  for (const fecha of fechasDelPermiso(t)) {
    const fila = filas[periodoDeFecha(fecha)];
    if (!fila) return null;
    const turno = turnoDelDia(fila, Number(fecha.slice(8)), t.id);
    if (!turno) continue;
    const enFecha = horarioEnFecha(fecha, turno.horario);
    if (!enFecha) return null;
    if (enFecha.inicio.getTime() < inicioPermiso.getTime() - MS_HORA || enFecha.inicio >= finPermiso) continue;
    dias.push({ fecha, ...enFecha, horas: turno.horas });
  }

  const total = dias.reduce((acc, d) => acc + d.horas, 0);
  if (dias.length === 0 || typeof t.horas !== "number" || Math.abs(total - t.horas) > 0.01) return null;

  const tramos: (TramoLicencia & { ultimaFecha: string })[] = [];
  for (const d of dias) {
    const actual = tramos[tramos.length - 1];
    if (actual && diaSiguiente(actual.ultimaFecha) === d.fecha) {
      actual.fin = d.fin;
      actual.horas += d.horas;
      actual.ultimaFecha = d.fecha;
    } else {
      tramos.push({ inicio: d.inicio, fin: d.fin, horas: d.horas, ultimaFecha: d.fecha });
    }
  }
  if (tramos.length < 2) return null;

  // Los extremos del permiso mandan sobre el horario del plan (así quedó aprobado).
  tramos[0].inicio = inicioPermiso;
  tramos[tramos.length - 1].fin = finPermiso;
  return tramos.map(({ inicio, fin, horas }) => ({ inicio, fin, horas }));
}

/** Periodos "YYYY-MM" del plan que hay que leer para partir el permiso (ninguno si es de un turno). */
export const periodosParaTramos = (t: Pick<TramitePersonal, "fechaInicio" | "fechaFin">): string[] =>
  esPermisoDeUnTurno(t) ? [] : [...new Set(fechasDelPermiso(t).map(periodoDeFecha))];
