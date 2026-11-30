import { collection, getDocs, query, where, Timestamp } from "@/lib/firestoreMeter";
import { db } from "@/lib/firebase";
import type { FilaPlanTrabajo, PermisoTramitePlan, TramitePersonal } from "@/types";
import { getHorario } from "@/lib/esdomed/horarios";
import { toDate } from "@/lib/pacientes/helpers";
import { normalizarCodigoMarcacion } from "@/lib/esdomed/catalogo-plan";

// Puente entre los trámites de personal (A1/A2/A4, permisos con/sin goce y compensatorio) y el
// plan de trabajo de ESDOMED. Un permiso APROBADO se refleja como marca "PER"
// en los días de turno que cubre; una fracción de turno conserva el código y
// se anota en `fila.permisos`.
//
// La aplicación tiene DOS vías (ambas usan `aplicarPermisoEnFilas`):
//   1. Al aprobar el trámite, si el plan del mes ya existe (transacción).
//   2. Al abrir el editor del plan, como respaldo: cubre permisos aprobados
//      antes de que exista el plan del mes.
// Es idempotente: un (tramiteId, dia) registrado en `fila.permisos` no se
// vuelve a aplicar, así el asistente puede corregir celdas sin pelear con la
// automatización.

// A.4 Compensatorio se pide igual que A.1 (es con goce de sueldo), pero en el
// formato de Control de Licencia va marcado como compensatorio. Los A.4 viejos
// que solo subían documento no traen fechas: no tocan el plan.
export const esPermisoPersonal = (t: Pick<TramitePersonal, "categoria">): boolean =>
  t.categoria === "A1_permiso_con_goce" || t.categoria === "A2_permiso_sin_goce" || t.categoria === "A4_compensatorio";

/** Fecha local "YYYY-MM-DD" de un Timestamp/Date de Firestore. */
export const fechaLocalISO = (valor: unknown): string | null => {
  const fecha = toDate(valor);
  if (!fecha || Number.isNaN(fecha.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}`;
};

/** Días calendario ("YYYY-MM-DD") que cubre el permiso, de inicio a fin. */
export const fechasDelPermiso = (tramite: Pick<TramitePersonal, "fechaInicio" | "fechaFin">): string[] => {
  const inicio = fechaLocalISO(tramite.fechaInicio);
  const fin = fechaLocalISO(tramite.fechaFin) ?? inicio;
  if (!inicio || !fin || fin < inicio) return [];

  const fechas: string[] = [];
  const cursor = new Date(`${inicio}T12:00:00`);
  const ultimo = new Date(`${fin}T12:00:00`);
  while (cursor <= ultimo) {
    const pad = (n: number) => String(n).padStart(2, "0");
    fechas.push(`${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}-${pad(cursor.getDate())}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return fechas;
};

export const periodoDeFecha = (fecha: string): string => fecha.slice(0, 7);

const MS_DIA = 24 * 60 * 60 * 1000;

/**
 * ¿El permiso cubre UN solo turno? Los turnos que amanecen (p. ej. 8 pm – 7 am)
 * guardan `fechaFin` al día siguiente, así que contar fechas calendario los
 * confunde con un permiso de dos días. Un solo turno = cabe en 24 h y a lo sumo
 * toca dos fechas contiguas; su jornada pertenece al día en que inicia.
 */
export const esPermisoDeUnTurno = (tramite: Pick<TramitePersonal, "fechaInicio" | "fechaFin">): boolean => {
  const fechas = fechasDelPermiso(tramite);
  if (fechas.length === 1) return true;
  if (fechas.length !== 2) return false;
  const inicio = toDate(tramite.fechaInicio);
  const fin = toDate(tramite.fechaFin);
  return !!inicio && !!fin && fin.getTime() - inicio.getTime() <= MS_DIA;
};

/** Días del plan sobre los que actúa el permiso: el de inicio si es de un turno; si no, todo el rango. */
export const fechasDePlanDelPermiso = (tramite: Pick<TramitePersonal, "fechaInicio" | "fechaFin">): string[] => {
  const fechas = fechasDelPermiso(tramite);
  return esPermisoDeUnTurno(tramite) ? fechas.slice(0, 1) : fechas;
};

/** Periodos "YYYY-MM" del plan que toca el permiso (normalmente uno). */
export const periodosDelPermiso = (tramite: Pick<TramitePersonal, "fechaInicio" | "fechaFin">): string[] =>
  [...new Set(fechasDePlanDelPermiso(tramite).map(periodoDeFecha))];

export interface ResultadoAplicarPermiso {
  filas: FilaPlanTrabajo[];
  cambio: boolean;      // hubo algo nuevo que aplicar
  completos: number;    // días marcados PER
  parciales: number;    // días anotados como fracción de turno
  sinTurno: number;     // días del permiso sin turno asignado (descanso/marca) — no se tocan
  sinFila: boolean;     // el empleado no tiene fila en este plan
}

/**
 * Aplica un permiso aprobado sobre las filas de UN mes. Regla completo/fracción:
 * un permiso de un solo día con `horas` menores a las del turno asignado es
 * fracción (la celda conserva el turno); todo lo demás marca "PER" el día.
 */
export function aplicarPermisoEnFilas(
  filas: FilaPlanTrabajo[],
  tramite: TramitePersonal,
  anio: number,
  mes: number,
): ResultadoAplicarPermiso {
  const sinCambios: ResultadoAplicarPermiso = { filas, cambio: false, completos: 0, parciales: 0, sinTurno: 0, sinFila: false };
  if (!tramite.id || !esPermisoPersonal(tramite)) return sinCambios;

  const fechas = fechasDePlanDelPermiso(tramite);
  const prefijo = `${anio}-${String(mes).padStart(2, "0")}-`;
  const diasDelMesPermiso = fechas.filter((f) => f.startsWith(prefijo)).map((f) => Number(f.slice(8)));
  if (diasDelMesPermiso.length === 0) return sinCambios;

  const filaIdx = filas.findIndex((f) => f.uid && f.uid === tramite.empleadoId);
  if (filaIdx === -1) return { ...sinCambios, sinFila: true };

  const fila = filas[filaIdx];
  const esUnSoloDia = fechas.length === 1;
  const yaAplicado = new Set((fila.permisos ?? []).map((p) => `${p.tramiteId}|${p.dia}`));

  const asignaciones = [...fila.asignaciones];
  const nuevos: PermisoTramitePlan[] = [];
  let completos = 0;
  let parciales = 0;
  let sinTurno = 0;

  for (const dia of diasDelMesPermiso) {
    if (dia < 1 || dia > asignaciones.length) continue;
    if (yaAplicado.has(`${tramite.id}|${dia}`)) continue;
    const celda = (asignaciones[dia - 1] ?? "").trim().toUpperCase();
    const horario = getHorario(celda);
    if (!horario) {
      // Día sin turno (descanso o marca especial): no hay jornada que cubrir.
      sinTurno++;
      continue;
    }
    const horas = typeof tramite.horas === "number" && tramite.horas > 0 ? tramite.horas : horario.horas;
    if (esUnSoloDia && horas < horario.horas) {
      nuevos.push({ dia, tramiteId: tramite.id, horas, parcial: true, codigoTurno: celda });
      parciales++;
    } else {
      asignaciones[dia - 1] = "PER";
      nuevos.push({ dia, tramiteId: tramite.id, horas: horario.horas, parcial: false, codigoTurno: celda });
      completos++;
    }
  }

  if (nuevos.length === 0) return { ...sinCambios, sinTurno };

  const filasNuevas = filas.map((f, i) =>
    i === filaIdx
      ? { ...f, asignaciones, permisos: [...(f.permisos ?? []), ...nuevos].sort((a, b) => a.dia - b.dia) }
      : f,
  );
  return { filas: filasNuevas, cambio: true, completos, parciales, sinTurno, sinFila: false };
}

/**
 * Vuelve a aplicar un permiso cuyas horas cambiaron (ajuste del admin). Deshace
 * lo que la automatización había hecho —devuelve el turno a las celdas que ella
 * marcó "PER" y quita su registro en `fila.permisos`— y aplica el permiso con
 * los datos nuevos. Una celda que el asistente ya editó a mano se respeta: su
 * registro se conserva y no se vuelve a tocar.
 */
export function reaplicarPermisoEnFilas(
  filas: FilaPlanTrabajo[],
  tramite: TramitePersonal,
  anio: number,
  mes: number,
): ResultadoAplicarPermiso {
  const filaIdx = filas.findIndex((f) => f.uid && f.uid === tramite.empleadoId);
  if (!tramite.id || filaIdx === -1) return aplicarPermisoEnFilas(filas, tramite, anio, mes);

  const fila = filas[filaIdx];
  const asignaciones = [...fila.asignaciones];
  const deshacer = (fila.permisos ?? []).filter((p) => {
    if (p.tramiteId !== tramite.id) return false;
    if (p.parcial) return true; // la celda conservó el turno: solo se quita el registro
    if ((asignaciones[p.dia - 1] ?? "").trim().toUpperCase() !== "PER") return false;
    asignaciones[p.dia - 1] = p.codigoTurno;
    return true;
  });
  if (deshacer.length === 0) return aplicarPermisoEnFilas(filas, tramite, anio, mes);

  const limpias = filas.map((f, i) =>
    i === filaIdx ? { ...f, asignaciones, permisos: (f.permisos ?? []).filter((p) => !deshacer.includes(p)) } : f,
  );
  const r = aplicarPermisoEnFilas(limpias, tramite, anio, mes);
  return r.cambio ? r : { ...r, filas: limpias, cambio: true };
}

/** Resultado de retirar un permiso del plan de un mes. */
export interface ResultadoQuitarPermiso {
  filas: FilaPlanTrabajo[];
  cambio: boolean;
  restaurados: number;  // días PER que volvieron a su turno
  parciales: number;    // fracciones de turno que dejaron de anotarse
  editados: number;     // celdas editadas a mano: se respetan, solo se quita el registro
}

/**
 * Retira un permiso anulado de las filas de un mes: devuelve el turno a las celdas
 * que la automatización marcó "PER" y borra su registro en `fila.permisos`. A
 * diferencia de `reaplicarPermisoEnFilas`, también borra el registro de una celda
 * editada a mano: el permiso ya no existe y esa celda no debe seguir citándolo.
 */
export function quitarPermisoDeFilas(filas: FilaPlanTrabajo[], tramiteId: string): ResultadoQuitarPermiso {
  let restaurados = 0;
  let parciales = 0;
  let editados = 0;

  const filasNuevas = filas.map((fila) => {
    const propios = (fila.permisos ?? []).filter((p) => p.tramiteId === tramiteId);
    if (propios.length === 0) return fila;

    const asignaciones = [...fila.asignaciones];
    for (const p of propios) {
      if (p.parcial) parciales++;
      else if ((asignaciones[p.dia - 1] ?? "").trim().toUpperCase() === "PER") {
        asignaciones[p.dia - 1] = p.codigoTurno;
        restaurados++;
      } else editados++;
    }
    return { ...fila, asignaciones, permisos: (fila.permisos ?? []).filter((p) => p.tramiteId !== tramiteId) };
  });

  return { filas: filasNuevas, cambio: restaurados + parciales + editados > 0, restaurados, parciales, editados };
}

/** Aplica una lista de permisos aprobados sobre las filas de un mes (para el editor). */
export function aplicarPermisosAprobados(
  filas: FilaPlanTrabajo[],
  tramites: TramitePersonal[],
  anio: number,
  mes: number,
): { filas: FilaPlanTrabajo[]; completos: number; parciales: number; empleados: string[] } {
  let actuales = filas;
  let completos = 0;
  let parciales = 0;
  const empleados = new Set<string>();
  for (const tramite of tramites) {
    const r = aplicarPermisoEnFilas(actuales, tramite, anio, mes);
    if (r.cambio) {
      actuales = r.filas;
      completos += r.completos;
      parciales += r.parciales;
      empleados.add(tramite.empleadoNombre);
    }
  }
  return { filas: actuales, completos, parciales, empleados: [...empleados] };
}

/**
 * Permisos personales APROBADOS cuya fecha de inicio cae alrededor del periodo.
 * Rango simple sobre `fechaInicio` (sin índice compuesto); el margen de 15 días
 * hacia atrás cubre permisos que arrancan el mes anterior y cruzan al actual.
 * Estado y categoría se filtran en el cliente.
 */
export async function cargarPermisosAprobadosDelPeriodo(anio: number, mes: number): Promise<TramitePersonal[]> {
  const desde = new Date(anio, mes - 1, 1);
  desde.setDate(desde.getDate() - 15);
  const hasta = new Date(anio, mes, 0, 23, 59, 59);
  const snap = await getDocs(
    query(
      collection(db, "tramites_personal"),
      where("fechaInicio", ">=", Timestamp.fromDate(desde)),
      where("fechaInicio", "<=", Timestamp.fromDate(hasta)),
    ),
  );
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() } as TramitePersonal))
    .filter((t) => t.estado === "aprobado" && esPermisoPersonal(t));
}

/** Registro de permiso aplicado en un día de la fila (para tooltips/indicadores). */
export function permisoDelDia(fila: Pick<FilaPlanTrabajo, "permisos">, dia: number): PermisoTramitePlan | undefined {
  return fila.permisos?.find((p) => p.dia === dia);
}

/** Minutos desde medianoche de una etiqueta de hora del catálogo ("7:00 am"). */
export function minutosDeEtiqueta(etiqueta: string): number | null {
  const match = etiqueta.trim().toLowerCase().match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return null;
  let hora = Number(match[1]) % 12;
  if (match[3].toLowerCase() === "pm") hora += 12;
  return hora * 60 + Number(match[2]);
}

// ── Privacidad de los permisos del personal de gestión ───────────────────────
// Pedido del usuario (2026-11-30): los permisos de los admin y del asistente
// ESDOMED no le interesan al personal operativo (no dependen de ellos para
// cubrir turnos) y verlos en el plan era cómo se enteraban de quién pidió
// permiso. El plan se sigue pintando igual (PER en la fila); solo al MOSTRARLO a
// quien no es admin ni asistente, en las filas de gestión cada día PER vuelve
// al turno que tenía y se quitan los registros de permiso (también las
// fracciones). Lo ven igual el admin, el asistente y la propia persona.

const ROLES_GESTION = ["admin", "asistente_esdomed"] as const;

/** Quien ve los permisos de todos en el plan: admin y asistente ESDOMED. */
export const vePermisosDeGestion = (role?: string | null): boolean =>
  !!role && (ROLES_GESTION as readonly string[]).includes(role);

export interface PersonalGestion {
  uids: Set<string>;
  codigos: Set<string>;
}

let cacheGestion: Promise<PersonalGestion> | null = null;

/** uid y código de marcación de los admin y asistentes (se lee una vez por sesión). */
export function cargarPersonalGestion(): Promise<PersonalGestion> {
  if (!cacheGestion) {
    cacheGestion = getDocs(query(collection(db, "usuarios"), where("role", "in", [...ROLES_GESTION])))
      .then((snap) => {
        const uids = new Set<string>();
        const codigos = new Set<string>();
        snap.docs.forEach((d) => {
          uids.add(d.id);
          const codigo = normalizarCodigoMarcacion((d.data() as { codigoMarcacion?: string }).codigoMarcacion);
          if (codigo) codigos.add(codigo);
        });
        return { uids, codigos };
      })
      .catch((err) => {
        cacheGestion = null;
        throw err;
      });
  }
  return cacheGestion;
}

/** Fila sin los permisos visibles: cada PER completo vuelve al turno que tenía. */
export function filaSinPermisos(fila: FilaPlanTrabajo): FilaPlanTrabajo {
  if (!fila.permisos?.length) return fila;
  const asignaciones = [...fila.asignaciones];
  for (const p of fila.permisos) {
    const i = p.dia - 1;
    if (!p.parcial && (asignaciones[i] ?? "").trim().toUpperCase() === "PER") asignaciones[i] = p.codigoTurno;
  }
  return { ...fila, asignaciones, permisos: [] };
}

/**
 * Filas del plan tal como las ve quien abre la vista: para el personal que no
 * es de gestión, las filas de admin/asistente salen sin sus permisos.
 */
export function filasVisiblesPlan(
  filas: FilaPlanTrabajo[],
  viewer: { uid?: string | null; role?: string | null },
  gestion: PersonalGestion | null,
): FilaPlanTrabajo[] {
  if (vePermisosDeGestion(viewer.role)) return filas;
  return filas.map((f) => {
    if (viewer.uid && f.uid === viewer.uid) return f;
    const esGestion = (f.uid && gestion?.uids.has(f.uid))
      || (gestion?.codigos.has(normalizarCodigoMarcacion(f.codigoMarcacion)) ?? false);
    // Sin la lista de gestión (falló la lectura) se ocultan los permisos de
    // todas las filas ajenas: mejor de más que dejar ver uno de gestión.
    return esGestion || !gestion ? filaSinPermisos(f) : f;
  });
}
