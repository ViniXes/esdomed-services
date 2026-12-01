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

export function visitaDePrueba(busqueda: string, permitida: boolean): VisitanteNavideno | null {
  if (!permitida) return null;
  const parametros = new URLSearchParams(busqueda);
  if (parametros.get("jack") === "1") return "jack";
  if (parametros.get("grinch") === "1") return "grinch";
  return null;
}
