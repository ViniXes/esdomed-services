// Teléfonos escritos a mano: un solo formato para guardarlos.
// Sin imports, para que las pruebas lo carguen solo.

/**
 * "71234567" → "7123-4567". Con código de país se conserva ("+50212345678");
 * el de El Salvador se quita. Vacío si no se escribió; null si no es un teléfono.
 */
export function normalizarTelefono(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return "";
  const conMas = s.startsWith("+");
  let d = s.replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("503")) d = d.slice(3);
  if (d.length === 8) return `${d.slice(0, 4)}-${d.slice(4)}`;
  if (d.length >= 7 && d.length <= 15) return `${conMas ? "+" : ""}${d}`;
  return null;
}
