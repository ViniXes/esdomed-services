import type { FilaPlanTrabajo, PlanTrabajo, UserProfile } from "@/types";
import { esMarcaEspecial, getHorario } from "@/lib/esdomed/horarios";
import {
  codigoAdministrativoHabitual,
  esAdministrativoPlan,
  normalizarCodigoMarcacion,
  normalizarMetadatosFilaPlan,
  GRUPO_CONSULTA_EXTERNA,
} from "@/lib/esdomed/catalogo-plan";
import {
  esDiaNoLaboralAdministrativo,
  primerDiaLaboralAdministrativo,
} from "@/lib/esdomed/calendario-plan";

// Helpers de calendario y armado de planes de trabajo ESDOMED.

// ── Grupos de trabajo ────────────────────────────────────────────────────────
// Cada empleado se asigna a un grupo dentro del mes (puede variar mes a mes).
// Consulta Externa va justo después de Administrativo: su personal (Kathya y
// Paola, administrativas destacadas en Consulta Externa) se presenta en la
// nómina debajo del bloque administrativo (pedido del usuario, 2026-11-18).
export const GRUPOS_ESDOMED = [
  "Administrativo",
  "Consulta Externa",
  "Grupo 1",
  "Grupo 2",
  "Grupo 3",
  "Grupo 4",
  "Equipo de emergencia",
  "Equipo de apoyo diurno / emergencia",
] as const;

export type GrupoEsdomed = (typeof GRUPOS_ESDOMED)[number];

// Estilos por grupo para badges/encabezados (colores distintos para identificar).
export const COLOR_GRUPO: Record<string, { badge: string; dot: string; barra: string; corto: string }> = {
  "Administrativo": {
    badge: "bg-[#1c1e4d]/10 text-[#1c1e4d] dark:bg-[var(--color-institutional-navy)] dark:text-[#c9a892]",
    dot: "bg-[#1c1e4d] dark:bg-[#c9a892]",
    barra: "bg-[#1c1e4d]/10 text-[#1c1e4d] dark:bg-[var(--color-institutional-navy)] dark:text-[#c9a892]",
    corto: "Adm",
  },
  "Grupo 1": {
    badge: "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
    dot: "bg-blue-500",
    barra: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
    corto: "G1",
  },
  "Grupo 2": {
    badge: "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300",
    dot: "bg-amber-500",
    barra: "bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300",
    corto: "G2",
  },
  "Grupo 3": {
    badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
    dot: "bg-emerald-500",
    barra: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300",
    corto: "G3",
  },
  "Grupo 4": {
    badge: "bg-teal-100 text-teal-700 dark:bg-teal-950 dark:text-teal-300",
    dot: "bg-teal-500",
    barra: "bg-teal-50 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300",
    corto: "G4",
  },
  "Equipo de emergencia": {
    badge: "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300",
    dot: "bg-rose-500",
    barra: "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300",
    corto: "Emerg.",
  },
  "Equipo de apoyo diurno / emergencia": {
    badge: "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300",
    dot: "bg-orange-500",
    barra: "bg-orange-50 text-orange-700 dark:bg-orange-950/60 dark:text-orange-300",
    corto: "Apoyo",
  },
  // Neutro a propósito: en el tema HNES orange/sky/violet/indigo se vuelven el
  // azul o el acento y se confundirían con Grupo 1, Grupo 4 o Apoyo.
  "Consulta Externa": {
    badge: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
    dot: "bg-slate-500 dark:bg-slate-400",
    barra: "bg-slate-200/70 text-slate-700 dark:bg-slate-700/60 dark:text-slate-200",
    corto: "C. Ext.",
  },
};

/** Orden de un grupo para ordenar filas (los sin grupo van al final). */
export function ordenGrupo(grupo: string | undefined | null): number {
  const i = GRUPOS_ESDOMED.indexOf((grupo ?? "") as GrupoEsdomed);
  return i === -1 ? 99 : i;
}

/**
 * Criterio único para ordenar las filas del plan: primero por grupo, luego por
 * el orden MANUAL (`orden`) si está definido, y como respaldo el jefe de primero
 * y el resto alfabético. Lo usan el editor, la impresión y la exportación a Excel.
 */
export function compararFilasPlan(a: FilaPlanTrabajo, b: FilaPlanTrabajo): number {
  const grupoDiff = ordenGrupo(a.grupo) - ordenGrupo(b.grupo);
  if (grupoDiff !== 0) return grupoDiff;

  const oa = a.orden;
  const ob = b.orden;
  if (typeof oa === "number" && typeof ob === "number") {
    if (oa !== ob) return oa - ob;
  } else if (typeof oa === "number") {
    return -1; // las filas con orden manual van antes que las que no lo tienen
  } else if (typeof ob === "number") {
    return 1;
  }

  const isJefeA = a.nombre.toLowerCase().includes("benjamin") && a.nombre.toLowerCase().includes("cardoza");
  const isJefeB = b.nombre.toLowerCase().includes("benjamin") && b.nombre.toLowerCase().includes("cardoza");
  if (isJefeA && !isJefeB) return -1;
  if (!isJefeA && isJefeB) return 1;

  return a.nombre.localeCompare(b.nombre);
}

export const NOMBRES_MES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

// Iniciales de día como en el formato oficial: D L M Mi J V S
const INICIALES_DIA = ["D", "L", "M", "Mi", "J", "V", "S"];

/** "YYYY-MM" → { anio, mes }. */
export function parsePeriodo(periodo: string): { anio: number; mes: number } {
  const [a, m] = periodo.split("-").map(Number);
  return { anio: a, mes: m };
}

/** { anio, mes(1-12) } → "YYYY-MM". */
export function formatPeriodo(anio: number, mes: number): string {
  return `${anio}-${String(mes).padStart(2, "0")}`;
}

/** Etiqueta legible, ej. "Junio 2026". */
export function labelPeriodo(periodo: string): string {
  const { anio, mes } = parsePeriodo(periodo);
  return `${NOMBRES_MES[mes - 1]} ${anio}`;
}

/** Cantidad de días del mes (mes 1-12). */
export function diasDelMes(anio: number, mes: number): number {
  return new Date(anio, mes, 0).getDate();
}

/** Lista de números de día [1..n] del mes. */
export function diasDelMesArray(anio: number, mes: number): number[] {
  return Array.from({ length: diasDelMes(anio, mes) }, (_, i) => i + 1);
}

/** Inicial del día de la semana para cada día del mes (alineado a diasDelMesArray). */
export function inicialesDeMes(anio: number, mes: number): string[] {
  return diasDelMesArray(anio, mes).map((dia) => {
    const dow = new Date(anio, mes - 1, dia).getDay(); // 0=Domingo
    return INICIALES_DIA[dow];
  });
}

/** True si el día (1-based) cae en sábado o domingo. */
export function esFinDeSemana(anio: number, mes: number, dia: number): boolean {
  const dow = new Date(anio, mes - 1, dia).getDay();
  return dow === 0 || dow === 6;
}

export const PERIODO_ACTUAL = (() => {
  const hoy = new Date();
  return formatPeriodo(hoy.getFullYear(), hoy.getMonth() + 1);
})();

/** Genera los últimos N y próximos M periodos alrededor del actual (para selectores). */
export function periodosCercanos(atras = 12, adelante = 2): string[] {
  const hoy = new Date();
  const out: string[] = [];
  for (let i = atras; i >= -adelante; i--) {
    const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1);
    out.push(formatPeriodo(d.getFullYear(), d.getMonth() + 1));
  }
  return out;
}

/**
 * Roster: usuarios que deben aparecer en el plan. Es el personal ESDOMED y,
 * además, un admin (superusuario) que también sea personal de ESDOMED — en cuyo
 * caso se identifica porque tiene código de marcación.
 */
export function esPersonalPlan(role: string, codigoMarcacion?: string): boolean {
  if (role === "esdomed" || role === "asistente_esdomed") return true;
  if (role === "admin") return Boolean(codigoMarcacion?.trim());
  return false;
}

/** Datos de un usuario del roster que necesita el plan (el rol decide el grupo por defecto). */
type UsuarioRosterPlan = Pick<UserProfile, "uid" | "nombre" | "codigoMarcacion" | "puesto"> & { role?: UserProfile["role"] };

/**
 * Construye una fila en blanco para un usuario, con `n` días sin asignar.
 * Si ya existía una fila previa (otro mes), se reutilizan nombre/puesto.
 */
export function filaDesdeUsuario(u: UsuarioRosterPlan, dias: number): FilaPlanTrabajo {
  return normalizarMetadatosFilaPlan({
    uid: u.uid,
    codigoMarcacion: u.codigoMarcacion?.trim() || "",
    nombre: u.nombre,
    puesto: u.puesto?.trim() || "",
    asignaciones: Array(dias).fill(""),
    observaciones: "",
    // El personal de agenda de Consulta Externa (agenda_ce) entra solo en su
    // grupo, como administrativo, justo debajo del bloque Administrativo.
    ...(u.role === "agenda_ce" ? { grupo: GRUPO_CONSULTA_EXTERNA, tipoJornada: "Administrativo" as const } : {}),
  });
}

export interface OpcionesSincronizarFilas {
  /**
   * Usuarios del roster que se quitaron a mano de este mes ("Quitar de este
   * mes"): no se vuelven a agregar al sincronizar.
   */
  excluirUids?: Iterable<string>;
  /**
   * Conserva las filas del plan cuyo usuario ya no está en el roster (dado de
   * baja, rol cambiado o usuario eliminado). Es lo correcto al abrir un mes que
   * YA existe: la persona trabajó ese mes y su fila es historial para RH; sin
   * esto, cualquier re-guardado del mes la hacía desaparecer en silencio.
   * Un mes NUEVO se arma solo con el roster vigente (prepararFilasNuevoPeriodo),
   * así que ahí no aplica y los dados de baja no se heredan.
   */
  conservarFilasSinUsuario?: boolean;
}

/** Ajusta el largo de asignaciones al mes (por si cambió de febrero a marzo). */
function ajustarAsignaciones(asignaciones: string[] | undefined, dias: number): string[] {
  return Array(dias)
    .fill("")
    .map((_, i) => asignaciones?.[i] ?? "");
}

/**
 * Mezcla el roster actual de usuarios con un plan existente: conserva las
 * asignaciones ya guardadas y agrega filas nuevas para usuarios sin fila.
 * Empareja por uid, y como respaldo por código de marcación.
 */
export function sincronizarFilas(
  usuarios: UsuarioRosterPlan[],
  filasPrevias: FilaPlanTrabajo[],
  dias: number,
  opciones: OpcionesSincronizarFilas = {},
): FilaPlanTrabajo[] {
  const porUid = new Map(filasPrevias.filter((f) => f.uid).map((f) => [f.uid, f]));
  const porCodigo = new Map(
    filasPrevias
      .filter((f) => f.codigoMarcacion)
      .map((f) => [normalizarCodigoMarcacion(f.codigoMarcacion), f]),
  );
  const emparejadas = new Set<FilaPlanTrabajo>();
  const excluidos = new Set(opciones.excluirUids ?? []);

  const filas = usuarios.filter((u) => !excluidos.has(u.uid)).map((u) => {
    const previa =
      (u.uid && porUid.get(u.uid)) ||
      (u.codigoMarcacion && porCodigo.get(normalizarCodigoMarcacion(u.codigoMarcacion))) ||
      null;
    if (previa) {
      emparejadas.add(previa);
      return normalizarMetadatosFilaPlan({
        ...previa,
        uid: u.uid,
        nombre: u.nombre,
        puesto: u.puesto?.trim() || previa.puesto || "",
        codigoMarcacion: u.codigoMarcacion?.trim() || previa.codigoMarcacion || "",
        asignaciones: ajustarAsignaciones(previa.asignaciones, dias),
      });
    }
    return filaDesdeUsuario(u, dias);
  });

  if (!opciones.conservarFilasSinUsuario) return filas;

  // Filas guardadas sin usuario vigente: se conservan tal cual (el orden visible
  // lo decide compararFilasPlan por grupo/orden, no la posición en el arreglo).
  const sinUsuario = filasPrevias
    .filter((f) => !emparejadas.has(f))
    .map((f) => normalizarMetadatosFilaPlan({ ...f, asignaciones: ajustarAsignaciones(f.asignaciones, dias) }));
  return [...filas, ...sinUsuario];
}


function filaCoincidente(
  filas: FilaPlanTrabajo[],
  referencia: Pick<FilaPlanTrabajo, "uid" | "codigoMarcacion">,
): FilaPlanTrabajo | undefined {
  return (
    filas.find((f) => referencia.uid && f.uid === referencia.uid) ||
    filas.find(
      (f) =>
        normalizarCodigoMarcacion(f.codigoMarcacion) !== "" &&
        normalizarCodigoMarcacion(f.codigoMarcacion) === normalizarCodigoMarcacion(referencia.codigoMarcacion),
    )
  );
}

/** Rellena un mes administrativo y deja vacíos fines de semana y asuetos. */
export function asignacionesAdministrativasDelMes(
  codigo: string,
  anio: number,
  mes: number,
  dias = diasDelMes(anio, mes),
): string[] {
  const valor = codigo.trim().toUpperCase();
  return Array.from({ length: dias }, (_, indice) =>
    esDiaNoLaboralAdministrativo(anio, mes, indice + 1) ? "" : valor,
  );
}

/**
 * Construye un mes nuevo conservando metadatos del mes anterior. Los operativos
 * empiezan sin turnos; los administrativos reutilizan su código habitual solo
 * en días laborables.
 */
export function prepararFilasNuevoPeriodo(
  usuarios: UsuarioRosterPlan[],
  planAnterior: PlanTrabajo | null,
  anio: number,
  mes: number,
): FilaPlanTrabajo[] {
  const dias = diasDelMes(anio, mes);
  const anteriores = planAnterior?.filas ?? [];
  return sincronizarFilas(usuarios, anteriores, dias).map((fila) => {
    const origen = filaCoincidente(anteriores, fila);
    // Los permisos y vacaciones aplicados pertenecen al mes de origen; un mes
    // nuevo arranca sin ellos (las vacaciones del mes las pinta la programación).
    const sinPermisos = { ...fila };
    delete sinPermisos.permisos;
    delete sinPermisos.vacaciones;
    const normalizada = normalizarMetadatosFilaPlan(sinPermisos);
    if (!esAdministrativoPlan(normalizada)) {
      return { ...normalizada, asignaciones: Array(dias).fill("") };
    }
    const codigo = codigoAdministrativoHabitual(origen?.asignaciones ?? []);
    return {
      ...normalizada,
      asignaciones: codigo ? asignacionesAdministrativasDelMes(codigo, anio, mes, dias) : Array(dias).fill(""),
    };
  });
}

/**
 * Copia explícitamente un mes anterior. Además de los turnos conserva grupo,
 * orden y observaciones; para administrativos reconstruye el calendario laboral.
 * Las vacaciones NO se copian (cada quien tiene un solo periodo al año): sus
 * días quedan de descanso y el editor vuelve a pintar las programadas del mes.
 */
export function copiarFilasMesAnterior(
  filasActuales: FilaPlanTrabajo[],
  planAnterior: PlanTrabajo,
  anio: number,
  mes: number,
): FilaPlanTrabajo[] {
  const dias = diasDelMes(anio, mes);
  return filasActuales.map((fila) => {
    const origen = filaCoincidente(planAnterior.filas ?? [], fila);
    if (!origen) return normalizarMetadatosFilaPlan(fila);
    const sinVacaciones = { ...fila };
    delete sinVacaciones.vacaciones;
    const combinada = normalizarMetadatosFilaPlan({
      ...sinVacaciones,
      grupo: origen.grupo ?? fila.grupo,
      tipoJornada: origen.tipoJornada ?? fila.tipoJornada,
      observaciones: origen.observaciones ?? fila.observaciones,
      ...(typeof origen.orden === "number" ? { orden: origen.orden } : {}),
    });
    if (esAdministrativoPlan(combinada)) {
      const codigo = codigoAdministrativoHabitual(origen.asignaciones);
      return {
        ...combinada,
        asignaciones: codigo ? asignacionesAdministrativasDelMes(codigo, anio, mes, dias) : Array(dias).fill(""),
      };
    }
    return {
      ...combinada,
      asignaciones: Array.from({ length: dias }, (_, indice) => {
        const celda = origen.asignaciones[indice] ?? "";
        return celda.trim().toUpperCase() === "VAC" ? "" : celda;
      }),
    };
  });
}

function minutosHora(etiqueta: string): number | null {
  const valor = etiqueta.trim().toLowerCase();
  const match = valor.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!match) return null;
  let hora = Number(match[1]) % 12;
  if (match[3].toLowerCase() === "pm") hora += 12;
  return hora * 60 + Number(match[2]);
}

function turnoAmaneceAlDiaSiguiente(codigo: string): boolean {
  const horario = getHorario(codigo);
  if (!horario || horario.horas < 12) return false;
  const entrada = minutosHora(horario.entrada);
  const salida = minutosHora(horario.salida);
  return entrada !== null && salida !== null && salida <= entrada;
}

export function bloqueoInicioMes(
  fila: FilaPlanTrabajo,
  planAnterior: PlanTrabajo | null,
): { codigo: string; diaAnterior: number } | null {
  if (!planAnterior || esAdministrativoPlan(fila)) return null;
  const origen = filaCoincidente(planAnterior.filas ?? [], fila);
  if (!origen) return null;
  const diaAnterior = origen.asignaciones.length;
  const codigo = (origen.asignaciones[diaAnterior - 1] ?? "").trim().toUpperCase();
  return turnoAmaneceAlDiaSiguiente(codigo) ? { codigo, diaAnterior } : null;
}

export function validarAsignacionPlan(
  fila: FilaPlanTrabajo,
  dia: number,
  codigo: string,
  anio: number,
  mes: number,
  planAnterior: PlanTrabajo | null,
): string | null {
  const valor = codigo.trim().toUpperCase();
  if (!valor) return null;
  if (esAdministrativoPlan(fila) && esDiaNoLaboralAdministrativo(anio, mes, dia)) {
    return `${fila.nombre} es personal administrativo y el día ${dia} no es laborable.`;
  }
  if (!esAdministrativoPlan(fila) && dia === 1 && getHorario(valor)) {
    const bloqueo = bloqueoInicioMes(fila, planAnterior);
    if (bloqueo) {
      return `${fila.nombre} tuvo ${bloqueo.codigo} el último día del mes anterior y ese turno amanece el día 1.`;
    }
  }
  return null;
}

/** Guía de ciclo cada cuatro días, incluyendo la continuidad del mes anterior. */
export function casillasSugeridasPlan(
  fila: FilaPlanTrabajo,
  planAnterior: PlanTrabajo | null,
): boolean[] {
  const n = fila.asignaciones.length;
  const salida = new Array(n).fill(false);
  let ultimoTurno = -1;
  for (let indice = 0; indice < n; indice++) {
    if (getHorario(fila.asignaciones[indice])) ultimoTurno = indice;
  }

  if (ultimoTurno >= 0) {
    for (let indice = ultimoTurno + 4; indice < n; indice += 4) {
      if (!(fila.asignaciones[indice] ?? "").trim()) salida[indice] = true;
    }
    return salida;
  }

  if (!planAnterior) return salida;
  const origen = filaCoincidente(planAnterior.filas ?? [], fila);
  if (!origen) return salida;
  let ultimoDiaAnterior = 0;
  for (let indice = origen.asignaciones.length - 1; indice >= 0; indice--) {
    if (getHorario(origen.asignaciones[indice])) {
      ultimoDiaAnterior = indice + 1;
      break;
    }
  }
  if (!ultimoDiaAnterior) return salida;
  let primerDia = ultimoDiaAnterior + 4 - origen.asignaciones.length;
  while (primerDia <= 0) primerDia += 4;
  for (let dia = primerDia; dia <= n; dia += 4) {
    if (!(fila.asignaciones[dia - 1] ?? "").trim()) salida[dia - 1] = true;
  }
  return salida;
}

export function autocompletarAdministrativoSiCorresponde(
  fila: FilaPlanTrabajo,
  dia: number,
  codigo: string,
  anio: number,
  mes: number,
): FilaPlanTrabajo | null {
  if (!esAdministrativoPlan(fila)) return null;
  const horario = getHorario(codigo);
  if (!horario || (horario.tipo !== "Administrativo" && horario.tipo !== "Medico Administrativo")) return null;
  const primerDia = primerDiaLaboralAdministrativo(anio, mes, fila.asignaciones.length);
  if (primerDia !== dia) return null;
  return {
    ...normalizarMetadatosFilaPlan(fila),
    asignaciones: asignacionesAdministrativasDelMes(codigo, anio, mes, fila.asignaciones.length),
  };
}

export interface ValidacionReglasPlan {
  errores: string[];
  advertencias: string[];
}

/** Validaciones puras que también cubren datos introducidos por copia o arrastre. */
export function validarReglasFilasPlan(
  filas: FilaPlanTrabajo[],
  anio: number,
  mes: number,
  planAnterior: PlanTrabajo | null,
): ValidacionReglasPlan {
  const errores: string[] = [];
  const advertencias: string[] = [];
  filas.forEach((fila) => {
    fila.asignaciones.forEach((codigoRaw, indice) => {
      const codigo = codigoRaw.trim().toUpperCase();
      if (!codigo) return;
      const dia = indice + 1;
      if (!getHorario(codigo) && !esMarcaEspecial(codigo)) {
        errores.push(`${fila.nombre}, día ${dia}: código desconocido (${codigo}).`);
      }
      const restriccion = validarAsignacionPlan(fila, dia, codigo, anio, mes, planAnterior);
      if (restriccion) errores.push(restriccion);
    });

    if (esAdministrativoPlan(fila)) return;
    const origen = planAnterior ? filaCoincidente(planAnterior.filas ?? [], fila) : undefined;
    if (!origen) return;
    let ultimoDiaAnterior = 0;
    for (let indice = origen.asignaciones.length - 1; indice >= 0; indice--) {
      const horario = getHorario(origen.asignaciones[indice]);
      if (horario?.horas === 24) {
        ultimoDiaAnterior = indice + 1;
        break;
      }
    }
    if (!ultimoDiaAnterior) return;
    const primerTurnoActual = fila.asignaciones.findIndex((codigo) => getHorario(codigo)?.horas === 24) + 1;
    if (!primerTurnoActual) return;
    let sugerido = ultimoDiaAnterior + 4 - origen.asignaciones.length;
    while (sugerido <= 0) sugerido += 4;
    if (primerTurnoActual !== sugerido) {
      advertencias.push(
        `${fila.nombre}: el primer turno de 24 horas está en el día ${primerTurnoActual}; la continuidad sugerida es el día ${sugerido}.`,
      );
    }
  });
  return { errores: [...new Set(errores)], advertencias: [...new Set(advertencias)] };
}

/** Encuentra la fila de un usuario dentro de un plan (por uid o código). */
export function filaDeUsuario(plan: Pick<PlanTrabajo, "filas">, u: Pick<UserProfile, "uid" | "codigoMarcacion">): FilaPlanTrabajo | undefined {
  return (
    plan.filas.find((f) => f.uid && f.uid === u.uid) ||
    (u.codigoMarcacion
      ? plan.filas.find((f) => f.codigoMarcacion?.trim() === u.codigoMarcacion?.trim())
      : undefined)
  );
}
