// La temporada y el límite compartido siguen la fecha del hospital.
export type VisitanteNavideno = "grinch" | "jack";

export const PROBABILIDAD_VISITA_NAVIDENA = 0.08;
export const DURACION_VISITA_MS: Record<VisitanteNavideno, number> = {
  grinch: 4_000,
  jack: 4_800,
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

export function claveNavidad(usuarioId: string): string {
  // Conservar la clave del Grinch respeta las visitas que ya ocurrieron hoy.
  return "esdomed:navidad:v1:" + usuarioId;
}

// Quién visitó hoy va en una clave aparte: la de `claveNavidad` guarda solo la
// fecha y cambiarle el formato repetiría la visita de quien ya la tuvo hoy.
export function claveVisitante(usuarioId: string): string {
  return claveNavidad(usuarioId) + ":visitante";
}

export function anotarVisita(fecha: string, visitante: VisitanteNavideno): string {
  return fecha + "|" + visitante;
}

// Lo que dejó la visita (la esfera robada o la calaverita) dura hasta medianoche.
export function visitaAnotada(valor: string | null, fecha: string | null): VisitanteNavideno | null {
  if (!valor || !fecha) return null;
  const [dia, visitante] = valor.split("|");
  if (dia !== fecha) return null;
  return visitante === "grinch" || visitante === "jack" ? visitante : null;
}

export function sortearVisitaNavidena(
  fecha: string | null,
  ultimoDiaVisto: string | null,
  diaIntentadoEnSesion: string | null,
  azar: number,
): VisitanteNavideno | null {
  if (!fecha || ultimoDiaVisto === fecha || diaIntentadoEnSesion === fecha
    || !(azar >= 0 && azar < PROBABILIDAD_VISITA_NAVIDENA)) return null;
  // Un solo sorteo: 4 % Grinch, 4 % Jack y 92 % sin visita.
  return azar < PROBABILIDAD_VISITA_NAVIDENA / 2 ? "grinch" : "jack";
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
  santa: 5_200,
  reno: 4_600,
};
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
  if (parametros.get("jack") === "1") return "jack";
  if (parametros.get("grinch") === "1") return "grinch";
  return null;
}
