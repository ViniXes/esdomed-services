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
//
// Un tramo de dos o más días completos de 8 horas (la jornada administrativa)
// se expresa en días y sin hora de inicio ni fin, salvo que quien imprime las
// pida: "2 días del 17 al 18" se entiende mejor que "16 horas". Un solo día va
// en horas, con su hora de inicio y fin ("8 horas, de 7 a 3"), igual que los
// turnos que amanecen o de 12 y 24 horas, como los llena RRHH.

import type { FilaPlanTrabajo, TramitePersonal } from "@/types";
import { getHorario, type Horario } from "@/lib/esdomed/horarios";
import { esPermisoDeUnTurno, fechasDelPermiso, minutosDeEtiqueta, periodoDeFecha } from "@/lib/esdomed/permisos-plan";
import { toDate } from "@/lib/pacientes/helpers";

export interface TramoLicencia {
  inicio: Date;
  fin: Date;
  horas: number;
  /** Cuántos días si son dos o más y todos jornadas completas de 8 horas en el mismo día; si no, null (va en horas). */
  diasCompletos: number | null;
}

const MS_HORA = 60 * 60 * 1000;
/** Duración de la jornada que se expresa en días. */
export const HORAS_DIA_LICENCIA = 8;
/** Desde cuántos días seguidos un tramo va en días: un solo día va en horas. */
export const MIN_DIAS_LICENCIA = 2;

/** Turno que el permiso cubre ese día: el registrado al aplicarlo o, si aún no, el del plan. */
function turnoDelDia(fila: FilaPlanTrabajo, dia: number, tramiteId: string): { horario: Horario; horas: number; parcial: boolean } | null {
  const aplicado = fila.permisos?.find((p) => p.tramiteId === tramiteId && p.dia === dia);
  const horario = getHorario(aplicado ? aplicado.codigoTurno : fila.asignaciones[dia - 1]);
  if (!horario) return null;
  return { horario, horas: aplicado ? aplicado.horas : horario.horas, parcial: aplicado?.parcial ?? false };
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
 * Tramos de días seguidos que cubre el permiso (uno por control), o null si va
 * en un solo control con el rango tal cual, en horas: un permiso de un solo
 * turno, o no se puede saber con certeza (sin plan, sin fila, o las horas de
 * los turnos no suman las del trámite, p. ej. porque se pidió a mano o el plan
 * cambió).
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
  const dias: { fecha: string; inicio: Date; fin: Date; horas: number; completo: boolean }[] = [];
  for (const fecha of fechasDelPermiso(t)) {
    const fila = filas[periodoDeFecha(fecha)];
    if (!fila) return null;
    const turno = turnoDelDia(fila, Number(fecha.slice(8)), t.id);
    if (!turno) continue;
    const enFecha = horarioEnFecha(fecha, turno.horario);
    if (!enFecha) return null;
    if (enFecha.inicio.getTime() < inicioPermiso.getTime() - MS_HORA || enFecha.inicio >= finPermiso) continue;
    // Día completo: la jornada entera de 8 horas, de entrada a salida el mismo día.
    const completo =
      !turno.parcial &&
      turno.horas === HORAS_DIA_LICENCIA &&
      turno.horario.horas === HORAS_DIA_LICENCIA &&
      enFecha.fin.getDate() === enFecha.inicio.getDate();
    dias.push({ fecha, ...enFecha, horas: turno.horas, completo });
  }

  const total = dias.reduce((acc, d) => acc + d.horas, 0);
  if (dias.length === 0 || typeof t.horas !== "number" || Math.abs(total - t.horas) > 0.01) return null;

  const tramos: { inicio: Date; fin: Date; horas: number; dias: number; completos: boolean; ultimaFecha: string }[] = [];
  for (const d of dias) {
    const actual = tramos[tramos.length - 1];
    if (actual && diaSiguiente(actual.ultimaFecha) === d.fecha) {
      actual.fin = d.fin;
      actual.horas += d.horas;
      actual.dias++;
      actual.completos &&= d.completo;
      actual.ultimaFecha = d.fecha;
    } else {
      tramos.push({ inicio: d.inicio, fin: d.fin, horas: d.horas, dias: 1, completos: d.completo, ultimaFecha: d.fecha });
    }
  }

  // Los extremos del permiso mandan sobre el horario del plan (así quedó aprobado).
  tramos[0].inicio = inicioPermiso;
  tramos[tramos.length - 1].fin = finPermiso;
  return tramos.map(({ inicio, fin, horas, dias: n, completos }) => ({
    inicio,
    fin,
    horas,
    diasCompletos: completos && n >= MIN_DIAS_LICENCIA ? n : null,
  }));
}

/** Periodos "YYYY-MM" del plan que hay que leer para los tramos del permiso (ninguno si es de un turno). */
export const periodosParaTramos = (t: Pick<TramitePersonal, "fechaInicio" | "fechaFin">): string[] =>
  esPermisoDeUnTurno(t) ? [] : [...new Set(fechasDelPermiso(t).map(periodoDeFecha))];
