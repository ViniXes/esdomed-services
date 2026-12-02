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
// Ahí no hay sorteo por persona: el Grinch pasa una vez por tramo, se lleva la
// esfera dorada y la devuelve a los pocos minutos. En el rato libre del mismo
// tramo se asoma un invitado: Santa o Rodolfo, uno cada vez. El horario sale
// del reloj y no de un azar local: todas las pantallas de una sala lo ven a la
// vez, y recargar una no adelanta ni repite la visita.

/** Una visita del Grinch (y una de un invitado) por cada tramo de este largo. */
export const TRAMO_VISITA_PANTALLA_MIN = 20;
/** Dentro del tramo, el robo cae entre estos minutos (al azar, fijo para ese tramo). */
export const ROBO_PANTALLA_DESDE_MIN = 3;
export const ROBO_PANTALLA_HASTA_MIN = 14;
/** Lo que tarda el Grinch en devolver la esfera. */
export const ESFERA_FUERA_MIN = 4;

/** Los que solo se asoman en la pantalla de llamados: no se llevan ni dejan nada. */
export type InvitadoPantalla = "santa" | "reno";
export const DURACION_INVITADO_MS: Record<InvitadoPantalla, number> = {
  santa: 5_200,
  reno: 4_600,
};
/** Lo más cerca que un invitado pasa del robo, de la devolución o del cambio de tramo. */
export const DISTANCIA_INVITADO_MIN = 2;
/** Cuánto espera el invitado a que la pantalla se quede quieta; después, esa visita se pierde. */
export const ESPERA_INVITADO_MS = 90_000;

const MINUTO_MS = 60_000;

// Azar fijo por tramo: el mismo número en cualquier equipo.
function azarDeTramo(tramo: number): number {
  let t = (tramo + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** La visita del tramo en que cae `ahoraMs`: cuándo se lleva la esfera y cuándo la devuelve. */
export function visitaDePantalla(ahoraMs: number): { robo: number; devolucion: number } {
  const tramoMs = TRAMO_VISITA_PANTALLA_MIN * MINUTO_MS;
  const tramo = Math.floor(ahoraMs / tramoMs);
  const margen = (ROBO_PANTALLA_HASTA_MIN - ROBO_PANTALLA_DESDE_MIN) * MINUTO_MS;
  const robo = tramo * tramoMs + ROBO_PANTALLA_DESDE_MIN * MINUTO_MS + Math.floor(azarDeTramo(tramo) * margen);
  return { robo, devolucion: robo + ESFERA_FUERA_MIN * MINUTO_MS };
}

/** A esta hora, ¿la esfera dorada de las pantallas está en manos del Grinch? */
export function esferaFueraEnPantalla(ahoraMs: number): boolean {
  const { robo, devolucion } = visitaDePantalla(ahoraMs);
  return ahoraMs >= robo && ahoraMs < devolucion;
}

/**
 * El invitado del tramo en que cae `ahoraMs`: quién se asoma y a qué hora llega.
 * Santa y Rodolfo se turnan, un tramo cada uno. Llega en uno de los dos ratos
 * libres del tramo (antes del robo o después de la devolución), lejos del
 * Grinch: así nunca hay dos visitas a la vez.
 */
export function invitadoDePantalla(ahoraMs: number): { quien: InvitadoPantalla; llega: number } {
  const tramoMs = TRAMO_VISITA_PANTALLA_MIN * MINUTO_MS;
  const tramo = Math.floor(ahoraMs / tramoMs);
  const inicio = tramo * tramoMs;
  const lejos = DISTANCIA_INVITADO_MIN * MINUTO_MS;
  const { robo, devolucion } = visitaDePantalla(ahoraMs);
  const antes = Math.max(0, robo - lejos - (inicio + MINUTO_MS));
  const despues = Math.max(0, inicio + tramoMs - lejos - (devolucion + lejos));
  // Los tramos negativos no existen: da un azar propio, distinto del que fija el robo.
  const punto = Math.floor(azarDeTramo(-tramo - 1) * (antes + despues));
  return {
    quien: tramo % 2 === 0 ? "santa" : "reno",
    llega: punto < antes ? inicio + MINUTO_MS + punto : devolucion + lejos + (punto - antes),
  };
}

/** Con `ahoraMs` dentro del rato en que el invitado puede entrar (su hora y la espera). */
export function invitadoPorEntrar(ahoraMs: number, llega: number): boolean {
  return ahoraMs >= llega && ahoraMs < llega + ESPERA_INVITADO_MS;
}

export function visitaDePrueba(busqueda: string, permitida: boolean): VisitanteNavideno | null {
  if (!permitida) return null;
  const parametros = new URLSearchParams(busqueda);
  if (parametros.get("jack") === "1") return "jack";
  if (parametros.get("grinch") === "1") return "grinch";
  return null;
}
