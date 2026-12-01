// La temporada y el límite diario siguen la fecha del hospital, incluso si
// el navegador está configurado en otra zona horaria.
export const PROBABILIDAD_GRINCH = 0.08;
export const DURACION_GRINCH_MS = 4_000;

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
  return "esdomed:navidad:v1:" + usuarioId;
}

export function sortearGrinch(
  fecha: string | null,
  ultimoDiaVisto: string | null,
  diaIntentadoEnSesion: string | null,
  azar: number,
): boolean {
  return !!fecha
    && ultimoDiaVisto !== fecha
    && diaIntentadoEnSesion !== fecha
    && azar >= 0
    && azar < PROBABILIDAD_GRINCH;
}
