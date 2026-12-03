// ────────────────────────────────────────────────────────────────────────────
// Globo de "Solicitudes SIS" del menú: documento-resumen en vez de sondeo.
//
// Las solicitudes SIS (creación de usuario y reposición de firma) traen datos
// personales y no se abren al navegador, así que su globo no puede escuchar la
// colección como los demás. Antes se sondeaba la API cada 2 minutos por pestaña
// y cada sondeo releía todas las pendientes (medido 2026-12-03: 40–50 mil
// lecturas al día). Ahora el servidor publica SOLO los conteos en
// `configuracion/solicitudes_sis` cada vez que entra o cambia de estado una
// solicitud, y el menú escucha ese documento: 1 lectura por cambio.
//
// `configuracion` es de lectura pública: aquí van conteos y horas, nunca
// nombres. Los nombres del aviso se piden a la API solo cuando llega una nueva.
//
// Lógica pura, sin dependencias: la usan el servidor, el menú y la prueba
// (`node scripts/test-contador-sis.mjs`).
// ────────────────────────────────────────────────────────────────────────────

export const COLECCION_SOLICITUDES_SIS = "solicitudes_usuarios_sis";
export const COLECCION_REPOSICIONES_SIS = "solicitudes_reposicion_llave_sis";

/** Documento que escucha el menú. Solo conteos y horas. */
export const DOC_RESUMEN_SIS = { coleccion: "configuracion", id: "solicitudes_sis" } as const;

/** Cuántas de las últimas solicitudes de cada tipo devuelve la API para el aviso. */
export const RECIENTES_POR_TIPO = 5;

export type TipoSolicitudSis = "usuario" | "reposicion_llave";

/** Pendientes de cada colección. */
export interface ConteoSis {
  usuarios: number;
  reposiciones: number;
}

/** Lo que la API entrega de una solicitud para armar el aviso. */
export interface SolicitudSisResumen {
  id: string;
  nombre: string;
  servicio: string;
  creadoEn: string | null;
  tipo: TipoSolicitudSis;
}

/** Hora (ms) de la última solicitud que entró, por tipo. */
export type LlegadasSis = Record<TipoSolicitudSis, number>;

/** Campo del resumen que guarda la hora de la última llegada de cada tipo. */
export const CAMPO_LLEGADA: Record<TipoSolicitudSis, "llegoUsuarioEn" | "llegoReposicionEn"> = {
  usuario: "llegoUsuarioEn",
  reposicion_llave: "llegoReposicionEn",
};

/** Las reposiciones de firma las atienden admin y asistente; DIMES solo consulta usuarios. */
export function veReposicionesSis(rol: string | null | undefined): boolean {
  return rol === "admin" || rol === "asistente_esdomed";
}

function entero(valor: unknown): number {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Milisegundos de un Timestamp de Firestore, una fecha, un ISO o un número. */
function milisegundos(valor: unknown): number {
  if (valor == null) return 0;
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
  if (typeof valor === "string") {
    const ms = Date.parse(valor);
    return Number.isNaN(ms) ? 0 : ms;
  }
  if (valor instanceof Date) return valor.getTime();
  const conMillis = valor as { toMillis?: () => number };
  if (typeof conMillis.toMillis === "function") return conMillis.toMillis();
  return 0;
}

/** Conteos del documento-resumen, tolerando que falte o venga incompleto. */
export function conteoDelResumen(datos: Record<string, unknown> | null | undefined): ConteoSis {
  return { usuarios: entero(datos?.usuarios), reposiciones: entero(datos?.reposiciones) };
}

/** El número del globo para quien mira: DIMES no cuenta las reposiciones. */
export function pendientesParaRol(conteo: ConteoSis, veReposiciones: boolean): number {
  return conteo.usuarios + (veReposiciones ? conteo.reposiciones : 0);
}

/**
 * Hora de la última llegada de cada tipo según el resumen. Si un campo falta
 * (resumen recién creado por un cambio de estado) se toma la hora del resumen:
 * así nada anterior a ese momento se anuncia como nuevo.
 */
export function llegadasDelResumen(
  datos: Record<string, unknown> | null | undefined,
  veReposiciones: boolean,
): LlegadasSis {
  const base = milisegundos(datos?.actualizadoEn);
  return {
    usuario: milisegundos(datos?.[CAMPO_LLEGADA.usuario]) || base,
    reposicion_llave: veReposiciones ? milisegundos(datos?.[CAMPO_LLEGADA.reposicion_llave]) || base : 0,
  };
}

/** ¿Entró alguna solicitud desde la última vez que se miró? */
export function hayLlegadaNueva(antes: LlegadasSis, ahora: LlegadasSis): boolean {
  return ahora.usuario > antes.usuario || ahora.reposicion_llave > antes.reposicion_llave;
}

/**
 * Las solicitudes que toca anunciar: creadas después de la última llegada que
 * ya se conocía de su tipo y que no se hayan anunciado antes. De la más vieja
 * a la más nueva, para que el último aviso en pantalla sea el más reciente.
 */
export function solicitudesPorAvisar(
  lista: readonly SolicitudSisResumen[],
  desde: LlegadasSis,
  yaAvisadas: ReadonlySet<string>,
): SolicitudSisResumen[] {
  return lista
    .filter((s) => {
      if (!s || !s.id || yaAvisadas.has(s.id)) return false;
      const limite = desde[s.tipo];
      if (limite === undefined) return false;
      const creada = milisegundos(s.creadoEn);
      return creada > 0 && creada > limite;
    })
    .sort((a, b) => milisegundos(a.creadoEn) - milisegundos(b.creadoEn));
}

/** Texto del aviso, igual para una solicitud de usuario que para una reposición. */
export function avisoDeSolicitudSis(s: SolicitudSisResumen): { titulo: string; mensaje: string } {
  return {
    titulo: s.tipo === "reposicion_llave" ? "Nueva reposición de firma médica" : "Nueva solicitud de usuario SIS",
    mensaje: `${s.nombre} · ${s.servicio || "Servicio sin indicar"}`,
  };
}

/** ¿Cambió el número de pendientes al pasar de un estado a otro? Solo entonces hay que recontar. */
export function cambiaPendientes(estadoAntes: unknown, estadoDespues: unknown): boolean {
  return (estadoAntes === "pendiente") !== (estadoDespues === "pendiente");
}

// ── Publicación del resumen (servidor) ──────────────────────────────────────

/** Un instante de Firestore. En milisegundos se perdería el orden entre lecturas casi simultáneas. */
export interface Instante {
  seconds: number;
  nanoseconds: number;
}

export function esPosterior(a: Instante, b: Instante): boolean {
  return a.seconds > b.seconds || (a.seconds === b.seconds && a.nanoseconds > b.nanoseconds);
}

/**
 * Qué se escribe en el resumen:
 * - `"conteo"`: el conteo nuevo, con el instante al que corresponde.
 * - `"llegada"`: solo la hora de llegada (el conteo publicado es más nuevo).
 * - `"nada"`.
 */
export type EscrituraResumen = "conteo" | "llegada" | "nada";

/**
 * Decide qué escribir en el resumen al publicar un conteo.
 *
 * Dos cambios casi simultáneos cuentan cada uno por su lado y pueden llegar a
 * escribir en desorden; si ganara el que contó primero, el globo quedaría
 * desfasado hasta el siguiente cambio. Por eso el resumen guarda de cuándo es
 * su conteo (`contadoEn`) y un conteo más viejo nunca pisa a uno más nuevo.
 *
 * - `llegada`: entró una solicitud. Su hora se anota siempre: dispara el aviso.
 * - `cambio`: hubo un cambio real de estado. Se deja constancia del conteo
 *   aunque el número no varíe (entró una y se resolvió enseguida), para que el
 *   conteo intermedio, si llega tarde, no lo pise. Sin `cambio` (solo se está
 *   comprobando) no se escribe si ya coincide, para no despertar a los menús.
 */
export function decidirEscrituraResumen(p: {
  existe: boolean;
  publicado: ConteoSis;
  contadoEn: Instante | null | undefined;
  conteo: ConteoSis;
  leidoEn: Instante;
  llegada: boolean;
  cambio: boolean;
}): EscrituraResumen {
  if (!p.existe) return "conteo";
  if (p.contadoEn && !esPosterior(p.leidoEn, p.contadoEn)) return p.llegada ? "llegada" : "nada";
  const coincide = p.publicado.usuarios === p.conteo.usuarios && p.publicado.reposiciones === p.conteo.reposiciones;
  return coincide && !p.llegada && !p.cambio ? "nada" : "conteo";
}
