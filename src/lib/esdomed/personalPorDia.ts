import type { FilaPlanTrabajo } from "@/types";
import { getHorario, type Horario } from "@/lib/esdomed/horarios";
import { compararFilasPlan, ordenGrupo } from "@/lib/esdomed/plan";
import {
  MIN_DIA,
  estadoFilaEnDia,
  etiquetaSinTurno,
  fechaPlan,
  type EstadoDia,
  type PlanesPorPeriodo,
} from "@/lib/esdomed/turnos-dia";

// "Personal por día" (Mi horario → /esdomed-horarios/por-dia): quién del plan
// de trabajo ESDOMED entra a turno un día cualquiera, con su horario, quién no
// viene (permiso, vacaciones, incapacidad…) y quién descansa; por grupo o en una
// sola lista. Cuenta solo el turno que EMPIEZA ese día: quien termina en la
// mañana el turno del día anterior no aparece como de turno (pedido del
// usuario, 2026-12-07). Lógica pura sobre el plan ya leído; no escribe nada.
// Prueba: node scripts/test-personal-por-dia.mjs

/** Sección de la persona en su tarjeta, en este orden. */
export type SeccionDia = "turno" | "ausencia" | "descanso";

const ORDEN_SECCION: Record<SeccionDia, number> = { turno: 0, ausencia: 1, descanso: 2 };

export interface PersonaDelDia {
  fila: FilaPlanTrabajo;
  seccion: SeccionDia;
  /** Lo que dice el plan ese día (turno, ausencia o descanso). */
  estado: EstadoDia;
  /** Turno que tenía antes del permiso o la vacación que lo cubre (si se sabe). */
  turnoCubierto?: Horario;
}

export interface GrupoDelDia {
  /** "" = filas sin grupo. */
  grupo: string;
  personas: PersonaDelDia[];
  deTurno: number;
  ausentes: number;
}

export interface TotalesDelDia {
  /** Personas en el plan del mes. */
  personas: number;
  /** Entran a turno ese día. */
  deTurno: number;
  /** No vienen: permiso completo, vacaciones, incapacidad, licencia, maternidad. */
  ausentes: number;
  /** Entran, pero con permiso por una parte del turno. */
  permisoPorHoras: number;
  /** Descanso o asueto. */
  descansan: number;
}

export interface PersonalDelDia {
  periodo: string;
  dia: number;
  hayPlan: boolean;
  grupos: GrupoDelDia[];
  totales: TotalesDelDia;
}

/** Turno que el permiso completo o la vacación de ese día dejó sin cubrir. */
function turnoCubiertoEn(fila: FilaPlanTrabajo, dia: number, estado: EstadoDia): Horario | undefined {
  if (estado.codigo === "PER") {
    const permiso = fila.permisos?.find((p) => p.dia === dia && !p.parcial);
    return getHorario(permiso?.codigoTurno);
  }
  if (estado.codigo === "VAC") return getHorario(fila.vacaciones?.find((v) => v.dia === dia)?.codigoTurno);
  return undefined;
}

function seccionDe(estado: EstadoDia): SeccionDia {
  if (estado.tipo === "turno") return "turno";
  return estado.tipo === "ausencia" ? "ausencia" : "descanso";
}

/** De turno por hora de entrada; a igual hora (y en las demás secciones), como en el plan. */
export function compararPersonasDelDia(a: PersonaDelDia, b: PersonaDelDia): number {
  const s = ORDEN_SECCION[a.seccion] - ORDEN_SECCION[b.seccion];
  if (s !== 0) return s;
  const ta = a.seccion === "turno" ? a.estado.inicio : undefined;
  const tb = b.seccion === "turno" ? b.estado.inicio : undefined;
  if (ta != null && tb != null && ta !== tb) return ta - tb;
  return compararFilasPlan(a.fila, b.fila);
}

/** Grupos en el orden del plan; los que no están en el catálogo, por nombre; sin grupo al final. */
function compararGrupos(a: string, b: string): number {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  return ordenGrupo(a) - ordenGrupo(b) || a.localeCompare(b);
}

export function personalDelDia(planes: PlanesPorPeriodo, fecha: Date): PersonalDelDia {
  const { periodo, dia } = fechaPlan(fecha);
  const plan = planes[periodo];
  const totales: TotalesDelDia = { personas: 0, deTurno: 0, ausentes: 0, permisoPorHoras: 0, descansan: 0 };
  if (!plan) return { periodo, dia, hayPlan: false, grupos: [], totales };

  const porGrupo = new Map<string, PersonaDelDia[]>();
  for (const fila of plan.filas) {
    const estado = estadoFilaEnDia(fila, dia);
    const persona: PersonaDelDia = { fila, seccion: seccionDe(estado), estado };
    const cubierto = estado.tipo === "ausencia" ? turnoCubiertoEn(fila, dia, estado) : undefined;
    if (cubierto) persona.turnoCubierto = cubierto;

    // Cada persona cuenta en una sola sección: los totales suman `personas`.
    totales.personas++;
    if (persona.seccion === "turno") totales.deTurno++;
    else if (persona.seccion === "ausencia") totales.ausentes++;
    else totales.descansan++;
    if (estado.permisoParcial) totales.permisoPorHoras++;

    const grupo = fila.grupo?.trim() || "";
    porGrupo.set(grupo, [...(porGrupo.get(grupo) ?? []), persona]);
  }

  const grupos = [...porGrupo.entries()]
    .sort(([a], [b]) => compararGrupos(a, b))
    .map(([grupo, personas]): GrupoDelDia => ({
      grupo,
      personas: personas.sort(compararPersonasDelDia),
      deTurno: personas.filter((p) => p.seccion === "turno").length,
      ausentes: personas.filter((p) => p.seccion === "ausencia").length,
    }));

  return { periodo, dia, hayPlan: true, grupos, totales };
}

/**
 * Todo el personal del día en una sola lista, sin separar por grupo: primero
 * quien entra (por hora de entrada), luego quien no viene y al final quien descansa.
 */
export function listaDelDia(personal: PersonalDelDia): PersonaDelDia[] {
  return personal.grupos.flatMap((g) => g.personas).sort(compararPersonasDelDia);
}

// ── Textos (pantalla y Excel) ────────────────────────────────────────────────

/** Cómo está la persona ese día, en pocas palabras. */
export function textoSituacion(p: PersonaDelDia): string {
  if (p.seccion === "turno") return "De turno";
  if (p.estado.codigo === "ASU") return "Asueto";
  return etiquetaSinTurno(p.estado);
}

/** Lo que conviene saber además del turno: permiso por horas, turno que no se cubre, salida. */
export function notasPersona(p: PersonaDelDia): string[] {
  const notas: string[] = [];
  if (p.estado.permisoParcial) notas.push(`Permiso de ${p.estado.permisoParcial.horas} h`);
  if (p.turnoCubierto) notas.push(`Tenía ${p.turnoCubierto.codigo} (${p.turnoCubierto.entrada} – ${p.turnoCubierto.salida})`);
  if (p.estado.tipo === "turno" && p.estado.fin != null && p.estado.fin > MIN_DIA && p.estado.horario) {
    notas.push(`Sale al día siguiente a las ${p.estado.horario.salida}`);
  }
  return notas;
}

export const ENCABEZADO_EXCEL = [
  "Grupo", "Nombre", "Código de marcación", "Puesto", "Situación", "Turno", "Entrada", "Salida", "Horas", "Notas",
] as const;

/** Filas del Excel del día: todo el plan, en el orden de las personas dadas (el de la vista). */
export function filasExcelDelDia(personas: PersonaDelDia[]): (string | number)[][] {
  return personas.map((p) => {
    const h = p.seccion === "turno" ? p.estado.horario : undefined;
    return [
      p.fila.grupo?.trim() || "Sin grupo",
      p.fila.nombre,
      p.fila.codigoMarcacion || "",
      p.fila.puesto || "",
      textoSituacion(p),
      h?.codigo ?? (p.estado.tipo === "ausencia" ? p.estado.codigo : ""),
      h?.entrada ?? "",
      h?.salida ?? "",
      h?.horas ?? "",
      notasPersona(p).join("; "),
    ];
  });
}
