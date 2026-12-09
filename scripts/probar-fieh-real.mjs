// Corre el extractor real de FIEH sobre un PDF (sin casillas: no hay canvas en Node).
// Uso: node scripts/probar-fieh-real.mjs "<fieh.pdf>"
import { readFileSync, readdirSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const origen = new URL("../src/lib/simmow/", import.meta.url);
const tmp = join(tmpdir(), "fieh-prueba-" + process.pid);
mkdirSync(tmp, { recursive: true });
for (const f of readdirSync(origen)) {
  const src = readFileSync(new URL(f, origen), "utf8");
  if (f.endsWith(".ts")) {
    const js = ts.transpileModule(src, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, resolveJsonModule: true } }).outputText;
    writeFileSync(join(tmp, f.replace(/\.ts$/, ".cjs")), js.replace(/require\("(\.\/[^"]+?)(\.json)?"\)/g, (m, p, j) => (j ? `require("${p}.json")` : `require("${p}.cjs")`)));
  } else if (f.endsWith(".json")) writeFileSync(join(tmp, f), src);
}
const require = createRequire(join(tmp, "x.cjs"));
const { extraerFieh } = require(join(tmp, "fiehExtractor.cjs"));

const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(process.argv[2])), useSystemFonts: true }).promise;
const paginas = [];
for (let n = 1; n <= pdf.numPages; n++) {
  const c = await (await pdf.getPage(n)).getTextContent();
  const items = c.items.filter((i) => i.str !== undefined && i.str.trim() !== "").map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], w: i.width, h: i.height, fontName: i.fontName }));
  const rest = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas = [];
  for (const it of rest) { const l = lineas.find((l) => Math.abs(l[0].y - it.y) <= 5); l ? l.push(it) : lineas.push([it]); }
  const textoPlano = lineas.map((l) => { let t = "", fin = null; for (const it of [...l].sort((a, b) => a.x - b.x)) { if (fin !== null && it.x - fin > 1) t += " "; t += it.str; fin = it.x + it.w; } return t; }).join("\n");
  paginas.push({ numero: n, items, checkboxes: [], textoPlano });
}
const doc = { paginas, textoCompleto: paginas.map((p) => p.textoPlano).join("\n"), numPaginas: paginas.length };
const r = extraerFieh(doc);
const d = r.datos;
console.log({ TIPO_DOCUMENTO: d.TIPO_DOCUMENTO, TIPO_DOCUMENTO_VALOR: d.TIPO_DOCUMENTO_VALOR, NUM_DOCUMENTO: d.NUM_DOCUMENTO, FECHA_INGRESO: d.FECHA_INGRESO, HORA_INGRESO: d.HORA_INGRESO, DEPARTAMENTO: d.DEPARTAMENTO, DISTRITO: d.DISTRITO, FECHA_EGRESO: d.FECHA_EGRESO });
console.log(r.advertencias.filter((a) => /ocumento|ingreso|país|Paciente/i.test(a)));
rmSync(tmp, { recursive: true, force: true });
