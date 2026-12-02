// La temporada sigue la fecha del hospital.

// ── Banner de bienvenida ─────────────────────────────────────────────────────
// Cada vez que alguien abre el Inicio (o lo recarga) entra un visitante al azar,
// sin repetir al de la vez anterior (pedido del usuario, 2026-12-02: con el
// sorteo diario del 8 % casi nadie los veía). Si el Grinch se llevó la esfera
// dorada, la visita siguiente es él mismo devolviéndola. Todo vive en el
// navegador de cada persona: no cuesta lecturas de Firestore ni llamadas al servidor.

/** Los que pueden entrar al banner (Jack no va en la pantalla de llamados). */
export type VisitanteNavideno = "grinch" | "jack" | "santa" | "reno" | "muneco";
export const VISITANTES_BANNER: readonly VisitanteNavideno[] = ["grinch", "jack", "santa", "reno", "muneco"];
/** Quién entra esta vez: un visitante, o el Grinch que devuelve la esfera. */
export type VisitaBanner = VisitanteNavideno | "devolucion";

export const DURACION_VISITA_MS: Record<VisitanteNavideno, number> = {
  grinch: 4_000,
  jack: 4_800,
  santa: 5_200,
  reno: 4_600,
  muneco: 5_000,
};

const calendario = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/El_Salvador",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function fechaNavidena(ahora = new Date()): string | null {
  const partes = calendario.formatToParts(ahora);
  const parte = (tipo: Intl.DateTimeFormatPartTypes) => partes.find((p) => p.type === tipo)?.value;
  if (parte("month") !== "12") return null;
  return [parte("year"), parte("month"), parte("day")].join("-");
}

/** Lo que el banner recuerda entre visitas, por persona y navegador. */
export interface RecuerdoBanner {
  /** Quién vino la última vez, para no repetirlo. */
  anterior: VisitanteNavideno | null;
  /** El Grinch se llevó la esfera dorada y todavía no la devuelve. */
  robada: boolean;
}

// Clave nueva: la del sorteo diario (v1) guardaba solo una fecha.
export function claveBanner(usuarioId: string): string {
  return "esdomed:navidad:v2:" + usuarioId;
}

export function leerRecuerdo(valor: string | null): RecuerdoBanner {
  try {
    const r = JSON.parse(valor ?? "null") as Partial<RecuerdoBanner> | null;
    const anterior = VISITANTES_BANNER.find((v) => v === r?.anterior) ?? null;
    return { anterior, robada: r?.robada === true };
  } catch {
    return { anterior: null, robada: false };
  }
}

/**
 * Quién entra esta vez: con la esfera fuera, el Grinch que la devuelve; si no,
 * uno de los cinco al azar, sin repetir al de la vez anterior.
 */
export function visitaDelBanner(recuerdo: RecuerdoBanner, azar: number): VisitaBanner {
  if (recuerdo.robada) return "devolucion";
  const posibles = VISITANTES_BANNER.filter((v) => v !== recuerdo.anterior);
  const i = Math.floor(azar * posibles.length);
  return posibles[Number.isFinite(i) ? Math.min(posibles.length - 1, Math.max(0, i)) : 0];
}

/**
 * Lo que queda después de la visita. La esfera robada sigue fuera hasta que el
 * Grinch vuelve a colgarla; la calaverita de Jack dura solo mientras la página
 * sigue abierta.
 */
export function recuerdoTras(visita: VisitaBanner): RecuerdoBanner {
  return { anterior: visita === "devolucion" ? "grinch" : visita, robada: visita === "grinch" };
}

// ── Pantalla de llamados (TV de la sala de espera) ───────────────────────────
// Después de cada llamado, cuando la pantalla lleva un rato quieta, entra uno de
// los tres visitantes, al azar (pedido del usuario, 2026-12-02: con el horario
// por reloj nadie alcanzaba a ver ninguno), y mientras no hay llamados, uno cada
// 30 s. El Grinch se lleva la esfera dorada y en su siguiente turno la devuelve;
// Santa y Rodolfo solo se asoman. Un llamado nuevo corta la visita al instante.

/** Los que solo se asoman en la pantalla de llamados: no se llevan ni dejan nada. */
export type InvitadoPantalla = "santa" | "reno";
export const DURACION_INVITADO_MS: Record<InvitadoPantalla, number> = {
  santa: DURACION_VISITA_MS.santa,
  reno: DURACION_VISITA_MS.reno,
};
/** Los que solo se asoman, en la pantalla o en el banner (el muñeco de nieve es solo del banner). */
export type InvitadoNavideno = InvitadoPantalla | "muneco";
/** Quién entra tras un llamado: el Grinch a robar o a devolver la esfera, o un invitado. */
export type VisitaPantalla = "robo" | "devolucion" | InvitadoPantalla;

/** Tras un llamado, la pantalla debe quedarse quieta este rato para que entre un visitante. */
export const CALMA_TRAS_LLAMADO_MS = 10_000;
/** Sin llamados, entra otro visitante cuando pasa este rato desde la visita anterior (o el último llamado). */
export const REPOSO_ENTRE_VISITAS_MS = 30_000;

// Azar con semilla: el mismo llamado da el mismo visitante en todas las
// pantallas de la sala, porque todas reciben los mismos llamados.
function azarDe(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const VISITANTES_PANTALLA = ["grinch", "santa", "reno"] as const;
type VisitantePantalla = (typeof VISITANTES_PANTALLA)[number];

export function quienEsLaVisita(visita: VisitaPantalla): VisitantePantalla {
  return visita === "robo" || visita === "devolucion" ? "grinch" : visita;
}

/**
 * La visita que toca después del llamado `idLlamado`. Con la esfera fuera, el
 * Grinch vuelve a colgarla; si no, uno de los tres al azar, sin repetir al de la
 * vez anterior.
 */
export function visitaTrasLlamado(
  idLlamado: string,
  anterior: VisitaPantalla | null,
  esferaFuera: boolean,
): VisitaPantalla {
  if (esferaFuera) return "devolucion";
  const quien = anterior ? quienEsLaVisita(anterior) : null;
  const posibles = VISITANTES_PANTALLA.filter((v) => v !== quien);
  const elegido = posibles[Math.floor(azarDe(idLlamado) * posibles.length)];
  return elegido === "grinch" ? "robo" : elegido;
}

export function visitaDePrueba(busqueda: string, permitida: boolean): VisitanteNavideno | null {
  if (!permitida) return null;
  const parametros = new URLSearchParams(busqueda);
  // Si piden varios, manda el primero de esta lista.
  const orden: VisitanteNavideno[] = ["muneco", "reno", "santa", "jack", "grinch"];
  return orden.find((v) => parametros.get(v) === "1") ?? null;
}
