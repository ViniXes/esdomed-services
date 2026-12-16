// Cómo se ordena "Trámites de personal" para quien los presentó: primero lo que
// espera algo de la persona, luego lo que está en revisión, los permisos
// aprobados que aún no llegan y, al final, el historial por mes. Lógica pura;
// la lista está en components/tramites/MisTramitesLista.tsx.

import type { TramitePersonal } from "@/types";
import { toDate } from "@/lib/pacientes/helpers";
import { esPermisoDeUnTurno, esPermisoPersonal } from "@/lib/esdomed/permisos-plan";
import { faltaRecibidoRrhh } from "@/lib/tramitesPersonal";

/**
 * Un rechazo se queda arriba al menos estos días después de la respuesta: un
 * permiso diferido ya tiene la fecha pasada cuando lo rechazan, y sin este
 * margen se iría directo al historial sin que la persona lo viera.
 */
export const DIAS_RECHAZO_ARRIBA = 15;

const MS_DIA = 24 * 60 * 60 * 1000;
const DIA_CORTO = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MES_CORTO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** La fecha que importa de un trámite: la del permiso o, si no tiene, la de envío. */
export const fechaDeTramite = (t: TramitePersonal): Date | undefined =>
  toDate(t.fechaInicio) ?? toDate(t.creadoEn) ?? undefined;

export type GrupoMisTramites = "accion" | "revision" | "proximo" | "historial";

export function grupoDeTramite(t: TramitePersonal, ahora: Date): GrupoMisTramites {
  if (faltaRecibidoRrhh(t)) return "accion";
  if (t.estado === "pendiente") return "revision";
  const fin = (toDate(t.fechaFin) ?? toDate(t.fechaInicio))?.getTime() ?? 0;
  if (t.estado === "rechazado") {
    const respondido = (toDate(t.revisadoEn) ?? toDate(t.creadoEn))?.getTime() ?? 0;
    return Math.max(fin, respondido + DIAS_RECHAZO_ARRIBA * MS_DIA) >= ahora.getTime() ? "accion" : "historial";
  }
  if (t.estado === "aprobado" && esPermisoPersonal(t) && fin >= ahora.getTime()) return "proximo";
  return "historial";
}

export interface MesHistorial {
  periodo: string; // "2026-12"
  tramites: TramitePersonal[];
}

export interface MisTramitesAgrupados {
  accion: TramitePersonal[];
  revision: TramitePersonal[];
  /** Permisos aprobados que aún no terminan; el más cercano primero. */
  proximos: TramitePersonal[];
  historial: TramitePersonal[];
}

const ms = (f: Date | undefined | null) => f?.getTime() ?? 0;

export function agruparMisTramites(lista: TramitePersonal[], ahora: Date): MisTramitesAgrupados {
  const de = (g: GrupoMisTramites) => lista.filter((t) => grupoDeTramite(t, ahora) === g);
  const porEnvio = (a: TramitePersonal, b: TramitePersonal) => ms(toDate(b.creadoEn)) - ms(toDate(a.creadoEn));
  return {
    accion: de("accion").sort(porEnvio),
    revision: de("revision").sort(porEnvio),
    proximos: de("proximo").sort((a, b) => ms(fechaDeTramite(a)) - ms(fechaDeTramite(b))),
    historial: de("historial").sort((a, b) => ms(fechaDeTramite(b)) - ms(fechaDeTramite(a)) || porEnvio(a, b)),
  };
}

/** Historial (ya ordenado) en meses, del más reciente al más viejo. */
export function mesesDeHistorial(historial: TramitePersonal[]): MesHistorial[] {
  const meses: MesHistorial[] = [];
  for (const t of historial) {
    const f = fechaDeTramite(t);
    const periodo = f ? `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}` : "";
    const ultimo = meses[meses.length - 1];
    if (ultimo?.periodo === periodo) ultimo.tramites.push(t);
    else meses.push({ periodo, tramites: [t] });
  }
  return meses;
}

/** Los meses completos más recientes hasta juntar al menos `minimo` trámites. */
export function primerosMeses(meses: MesHistorial[], minimo: number): MesHistorial[] {
  let van = 0;
  const corte = meses.findIndex((m) => (van += m.tramites.length) >= minimo);
  return corte === -1 ? meses : meses.slice(0, corte + 1);
}

export type FamiliaTramite = "permisos" | "marcacion" | "otros";

export const FAMILIAS_TRAMITE: { id: FamiliaTramite; label: string }[] = [
  { id: "permisos", label: "Permisos" },
  { id: "marcacion", label: "Marcación" },
  { id: "otros", label: "Otros" },
];

export const familiaDeTramite = (t: Pick<TramitePersonal, "categoria">): FamiliaTramite =>
  esPermisoPersonal(t) ? "permisos" : t.categoria === "E_inconsistencias_marcacion" ? "marcacion" : "otros";

/** "15 dic" o, si no es del año en curso, "15 dic 2025". */
export const diaMes = (f: Date, ahora: Date): string =>
  `${f.getDate()} ${MES_CORTO[f.getMonth()]}${f.getFullYear() === ahora.getFullYear() ? "" : ` ${f.getFullYear()}`}`;

const conDia = (f: Date, texto: string) => `${DIA_CORTO[f.getDay()]} ${texto}`;

/**
 * Días del permiso: "lun 21 dic", "jue 17 – mié 23 dic" o "mié 30 dic – lun 4
 * ene 2027". Un turno que amanece es un solo día, el de entrada. Vacío si el
 * trámite no lleva fechas.
 */
export function diasDePermiso(t: Pick<TramitePersonal, "fechaInicio" | "fechaFin">, ahora: Date): string {
  const inicio = toDate(t.fechaInicio);
  if (!inicio) return "";
  const fin = toDate(t.fechaFin);
  if (!fin || esPermisoDeUnTurno(t)) return conDia(inicio, diaMes(inicio, ahora));
  const mismoMes = inicio.getMonth() === fin.getMonth() && inicio.getFullYear() === fin.getFullYear();
  return `${conDia(inicio, mismoMes ? String(inicio.getDate()) : diaMes(inicio, ahora))} – ${conDia(fin, diaMes(fin, ahora))}`;
}
