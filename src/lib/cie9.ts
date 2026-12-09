/**
 * Catálogo CIE-9-MC (volumen 3, procedimientos) de la app: lista tabular oficial del MINSAL,
 * versión 2024. Se genera con `node scripts/actualizar-cie9.mjs "<pdf>"` (cie-9/codes.json).
 * Las reglas de uso del MINSAL para codificar están en `cie9Reglas.ts`.
 *
 * Regla: nunca borrar un código del catálogo; para buscar usar `buscarCIE9()` (ignora tildes).
 */
export interface EntradaCIE9 {
  /**
   * Código tal como lo imprime el MINSAL: `NN` (sección), `NN.N` (categoría), `NN.NN`
   * (subcategoría), códigos propios del país con letra (`00.A1`, `51.7B`) y compuestos
   * de oftalmología (`13.2 + 13.71`).
   */
  code: string;
  description: string;
  /** El mismo código sale más de una vez en el PDF del MINSAL (conservadas todas las filas). */
  repetido?: boolean;
  /** Código como venía escrito en el PDF cuando tenía un descuido de digitación (`7.31`, `81. 9A`). */
  codigoEnPdf?: string;
  /** Incluye / Excluye / Codificar además / sinónimos, tal cual la lista tabular. */
  notas?: string;
}

interface ArchivoCIE9 {
  fuente: string;
  extraido: string;
  total: number;
  codigos: EntradaCIE9[];
}

export type NivelCIE9 = "seccion" | "categoria" | "subcategoria" | "compuesto";

let _cache: EntradaCIE9[] | null = null;
const _claves = new WeakMap<EntradaCIE9, { code: string; desc: string }>();

function sinTildes(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Clave de comparación de un código: sin punto, espacios ni mayúsculas ("47.01" ≡ "4701"). */
export function claveCodigoCIE9(code: string): string {
  return code.toLowerCase().replace(/[.\s]/g, "");
}

function claveDe(e: EntradaCIE9) {
  let k = _claves.get(e);
  if (!k) {
    k = { code: claveCodigoCIE9(e.code), desc: sinTildes(e.description) };
    _claves.set(e, k);
  }
  return k;
}

/** Todo el catálogo (5,300+ filas, 99 secciones). Se carga una vez y se reutiliza. */
export async function cargarCIE9(): Promise<EntradaCIE9[]> {
  if (_cache) return _cache;
  const mod = await import("../../cie-9/codes.json");
  _cache = (mod.default as unknown as ArchivoCIE9).codigos;
  return _cache;
}

/** Nivel del código: sección (`47`), categoría (`47.0`), subcategoría (`47.01`) o compuesto. */
export function nivelCIE9(code: string): NivelCIE9 {
  if (code.includes("+")) return "compuesto";
  if (!code.includes(".")) return "seccion";
  return code.split(".")[1].length === 1 ? "categoria" : "subcategoria";
}

/**
 * Búsqueda exacta por código, escrito como sea ("47.01", "4701", "00.a1"). Con códigos
 * repetidos en el PDF devuelve la primera fila.
 */
export function buscarCIE9PorCodigo(entradas: EntradaCIE9[], code: string): EntradaCIE9 | undefined {
  const k = claveCodigoCIE9(code);
  if (!k) return undefined;
  return entradas.find((e) => claveDe(e).code === k);
}

/**
 * Busca por inicio de código (con o sin punto) o por palabras de la descripción, sin tildes
 * ni mayúsculas. Los códigos van primero y, entre ellos, las secciones y categorías antes
 * que las subcategorías.
 */
export function buscarCIE9(entradas: EntradaCIE9[], query: string, max = 30): EntradaCIE9[] {
  const q = sinTildes(query.trim());
  if (!q) return [];
  const qCodigo = claveCodigoCIE9(q);
  const esCodigo = /^\d/.test(q) && /^[\d.a-z\s]+$/.test(q) && !/\s[a-z]{3,}/.test(q);

  const porCodigo: EntradaCIE9[] = [];
  const porDescripcion: EntradaCIE9[] = [];
  const palabras = q.split(/\s+/).filter(Boolean);
  const vistos = new Set<string>();

  for (const e of entradas) {
    if (porCodigo.length + porDescripcion.length >= max * 4) break;
    const k = claveDe(e);
    if (vistos.has(e.code)) continue;
    if (esCodigo && k.code.startsWith(qCodigo)) {
      porCodigo.push(e);
      vistos.add(e.code);
    } else if (palabras.every((p) => k.desc.includes(p))) {
      porDescripcion.push(e);
      vistos.add(e.code);
    }
  }

  return [...porCodigo, ...porDescripcion].slice(0, max);
}
