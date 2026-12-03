// Texto y fechas comunes a las pantallas del SIS (solicitudes de usuario,
// reposiciones de firma y usuarios deshabilitados). Lógica pura.

/** Sin tildes ni mayúsculas y con espacios simples: para comparar y buscar. */
export function claveTexto(valor: unknown): string {
  return String(valor ?? "")
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Cada palabra escrita debe aparecer en alguno de los textos, en cualquier orden. */
export function coincideTexto(buscado: string, textos: readonly unknown[]): boolean {
  const palabras = claveTexto(buscado).split(" ").filter(Boolean);
  if (palabras.length === 0) return true;
  const donde = textos.map(claveTexto).join(" ");
  return palabras.every((p) => donde.includes(p));
}

/** Hoy en El Salvador, YYYY-MM-DD. */
export function hoyElSalvador(ahora: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(ahora);
}

/** Fecha y hora de un registro, en hora de El Salvador: "28/11/2026 14:05". */
export function fechaHoraRegistro(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/El_Salvador", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).formatToParts(d);
  const p = (tipo: string) => partes.find((x) => x.type === tipo)?.value ?? "";
  return `${p("day")}/${p("month")}/${p("year")} ${p("hour")}:${p("minute")}`;
}

/** Solo el día de un registro, en hora de El Salvador: "28/11/2026". */
export function fechaRegistro(iso: string | null | undefined): string {
  const completa = fechaHoraRegistro(iso);
  return completa === "—" ? completa : completa.slice(0, 10);
}
