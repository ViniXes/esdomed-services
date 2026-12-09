// Comprueba el catálogo CIE-9-MC (cie-9/codes.json) y su lógica de búsqueda (src/lib/cie9.ts).
// Uso: node scripts/test-cie9.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const fuente = readFileSync(new URL("../src/lib/cie9.ts", import.meta.url), "utf8");
const js = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const modulo = { exports: {} };
new Function("exports", "module", js)(modulo.exports, modulo);
const m = modulo.exports;

const archivo = JSON.parse(readFileSync(new URL("../cie-9/codes.json", import.meta.url), "utf8"));
const L = archivo.codigos;
const porCodigo = new Map(L.map((c) => [c.code, c]));

// ── Estructura del catálogo ──
assert.equal(archivo.total, L.length, "el total del encabezado coincide");
assert.ok(L.length >= 5300, `catálogo completo (${L.length})`);
assert.ok(L.every((c) => c.code && c.description?.trim()), "todo código lleva descripción");
const RE = /^\d{2}(\.[0-9A-Z]{1,3})?( [+o] \d{2}\.[0-9A-Z]{1,3})*$/;
assert.deepEqual(L.filter((c) => !RE.test(c.code)).map((c) => c.code), [], "todos los códigos tienen formato válido");
assert.deepEqual(L.filter((c) => /^([a-záéíóúñ]|[([][a-záéíóúñ0-9])/.test(c.description)).map((c) => c.code), [], "ningún título empieza partido a la mitad");
// Los repetidos son los del propio PDF y quedan marcados.
const veces = new Map();
for (const c of L) veces.set(c.code, (veces.get(c.code) || 0) + 1);
for (const [code, n] of veces) if (n > 1) assert.ok(L.filter((c) => c.code === code).every((c) => c.repetido), `repetido marcado: ${code}`);

// ── Códigos conocidos (los usa la presentación del MINSAL y el SIMMOW diario) ──
const conocidos = {
  "47.0": /Apendicectom/i,
  "47.01": /Apendicectom/i,
  "51.23": /Colecistectom/i,
  "54.11": /Laparotom/i,
  "79.31": /fractura/i,
  "70.41": /Colpectom/i,
  "33.22": /bronc/i,
  "33.24": /bronqui/i,
  "38.93": /venoso|cateteri/i,
  "96.71": null, // el PDF del MINSAL no lo trae: no se inventa
};
for (const [code, re] of Object.entries(conocidos)) {
  if (re === null) continue;
  const e = porCodigo.get(code);
  assert.ok(e, `existe ${code}`);
  assert.match(e.description, re, `${code}: ${e.description}`);
}
assert.ok(!porCodigo.has("96.71"), "no se agregan códigos que el PDF no trae");

// Códigos del país con letra y compuestos de oftalmología.
assert.ok(porCodigo.has("00.A1"), "código del país con letra");
assert.ok(L.some((c) => c.code.includes("+")), "hay códigos compuestos");
// Descuidos de digitación reparados (el PDF decía "7.31", "81. 9A", "95 6A"…).
for (const code of ["07.31", "81.9A", "95.6A", "09.84", "06.94"]) {
  assert.ok(porCodigo.get(code)?.codigoEnPdf, `reparado: ${code}`);
}
// Descripciones completas, no cortadas en conectores.
assert.ok(
  L.every((c) => !/(,|(^|\s)(de|del|la|el|con|y|o|en|para|por|sobre))$/i.test(c.description) || /:$|,$/.test(c.description)),
  "ninguna descripción termina en un conector suelto"
);
assert.match(porCodigo.get("78.60").notas ?? "", /estimulador|fijación/i, "78.60 conserva sus notas");

// ── Lógica ──
assert.equal(m.claveCodigoCIE9("47.01"), "4701");
assert.equal(m.claveCodigoCIE9(" 00.a1 "), "00a1");
assert.equal(m.nivelCIE9("47"), "seccion");
assert.equal(m.nivelCIE9("47.0"), "categoria");
assert.equal(m.nivelCIE9("47.01"), "subcategoria");
assert.equal(m.nivelCIE9("00.A1"), "subcategoria");
assert.equal(m.nivelCIE9("13.2 + 13.71"), "compuesto");

assert.equal(m.buscarCIE9PorCodigo(L, "4701")?.code, "47.01", "código sin punto");
assert.equal(m.buscarCIE9PorCodigo(L, "47.01")?.code, "47.01");
assert.equal(m.buscarCIE9PorCodigo(L, "00.a1")?.code, "00.A1", "mayúsculas");
assert.equal(m.buscarCIE9PorCodigo(L, "99.99"), undefined, "código inexistente");
assert.equal(m.buscarCIE9PorCodigo(L, ""), undefined);

const porTexto = m.buscarCIE9(L, "apendicectomia");
assert.ok(porTexto.some((e) => e.code === "47.01"), "busca sin tildes");
assert.ok(porTexto.length <= 30);
const porPrefijo = m.buscarCIE9(L, "47.0");
assert.ok(porPrefijo.length >= 2 && porPrefijo[0].code.startsWith("47.0"), "prefijo de código");
assert.deepEqual(m.buscarCIE9(L, ""), []);
const palabras = m.buscarCIE9(L, "colecistectomia laparoscopica");
assert.ok(palabras.length > 0 && palabras.every((e) => /colecistectom/i.test(e.description.normalize("NFD").replace(/[̀-ͯ]/g, ""))), "varias palabras, cualquier orden");

console.log(`OK — ${L.length} códigos, ${[...veces.values()].filter((n) => n > 1).length} repetidos del PDF, ${L.filter((c) => c.codigoEnPdf).length} reparados.`);
