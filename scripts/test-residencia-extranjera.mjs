// Comprueba cómo se resuelve el departamento de SIMMOW para pacientes de otro país.
// Uso: node scripts/test-residencia-extranjera.mjs [fieh-de-extranjero.pdf]
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const fuente = readFileSync(new URL("../src/lib/simmow/residenciaExtranjera.ts", import.meta.url), "utf8");
const js = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const modulo = { exports: {} };
new Function("exports", "module", js)(modulo.exports, modulo);
const { resolverResidencia, esDepartamentoSalvadoreno, municipioGuatemala } = modulo.exports;

// Salvadoreños: no se tocan.
assert.deepEqual(resolverResidencia("La Libertad", "Salvadoreña"), { departamento: "La Libertad" });
assert.deepEqual(resolverResidencia("Ahuachapán", ""), { departamento: "Ahuachapán" });
assert.equal(esDepartamentoSalvadoreno("san  salvador"), true);
assert.equal(esDepartamentoSalvadoreno("Jutiapa"), false);
// Vacío: no se inventa.
assert.deepEqual(resolverResidencia("", ""), { departamento: "" });
assert.deepEqual(resolverResidencia("", "Salvadoreña"), { departamento: "" });
// Extranjero sin departamento (China, Japón…): Otros Países, para que no quede Ahuachapán.
const ch = resolverResidencia("", "China");
assert.equal(ch.departamento, "Otros Países");
assert.equal(ch.distrito, "Otros Países");
assert.equal(ch.reemplazado, true);
assert.equal(resolverResidencia("", "Japonesa").departamento, "Otros Países");
assert.equal(resolverResidencia("", "Hondureña").departamento, "Honduras");
assert.equal(resolverResidencia("", "Hondureña").distrito, "Honduras");
assert.equal(resolverResidencia("", "Guatemalteca").distrito, "Guatemala");
// Extranjero que vive en El Salvador: manda su departamento salvadoreño.
assert.deepEqual(resolverResidencia("San Salvador", "China"), { departamento: "San Salvador" });

// Otro país: país según la nacionalidad.
const g = resolverResidencia("Jutiapa", "Guatemalteca");
assert.equal(g.departamento, "Guatemala");
assert.equal(g.departamentoOriginal, "Jutiapa");
assert.equal(g.advertencia, undefined);
assert.equal(resolverResidencia("Olancho", "Hondureño").departamento, "Honduras");
assert.equal(resolverResidencia("Olancho", "hondureña").departamento, "Honduras");
assert.equal(resolverResidencia("Managua", "Nicaragüense").departamento, "Nicaragua");
assert.equal(resolverResidencia("Managua", "Nicaraguense").departamento, "Nicaragua");
assert.equal(resolverResidencia("San José", "Costarricense").departamento, "Costa Rica");
assert.equal(resolverResidencia("Colón", "Panameña").departamento, "Panamá");
// País sin valor propio en SIMMOW, o sin nacionalidad: Otros Países y aviso.
const o = resolverResidencia("Florida", "Estadounidense");
assert.equal(o.departamento, "Otros Países");
assert.match(o.advertencia, /otro país/);
assert.equal(resolverResidencia("Florida", "").departamento, "Otros Países");
assert.match(resolverResidencia("Florida", "").advertencia, /no trae nacionalidad/);
// Salvadoreño que vive fuera.
const s = resolverResidencia("Maryland", "Salvadoreña");
assert.equal(s.departamento, "Salvadoreño Residente Exterior");
assert.ok(s.advertencia);

// Municipio según las listas reales de SIMMOW (extraídas de egresosRecord.php).
assert.equal(resolverResidencia("Jutiapa", "Guatemalteca", "Asunción Mita").distrito, "Asuncion Mita");
assert.equal(resolverResidencia("Jutiapa", "Guatemalteca", "Pasaco").distrito, "Jutiapa", "municipio que SIMMOW no lista: queda el departamento");
assert.equal(resolverResidencia("Chiquimula", "Guatemalteca", "Camotán").distrito, "Camotan");
assert.equal(resolverResidencia("Chiquimula", "Guatemalteca", "Olopa").distrito, "Chiquimula");
assert.equal(resolverResidencia("Quetzaltenango", "Guatemalteca", "Xela").distrito, "Guatemala", "resto de Guatemala");
assert.equal(resolverResidencia("Olancho", "Hondureña", "Juticalpa").distrito, "Honduras", "un solo municipio: el país");
assert.equal(resolverResidencia("Managua", "Nicaragüense", "Managua").distrito, "Nicaragua");
assert.equal(resolverResidencia("Florida", "Estadounidense", "Miami").distrito, "Otros Países");
assert.equal(municipioGuatemala("", ""), "Guatemala");

// Con un FIEH real: el texto debe traer la nacionalidad que el extractor busca.
const pdf = process.argv[2];
if (pdf) {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(pdf)), useSystemFonts: true }).promise;
  const pag = await doc.getPage(1);
  const plano = (await pag.getTextContent()).items.map((i) => i.str).join(" ").replace(/\s+/g, " ");
  const nac = plano.match(/Nacionalidad:\s*(.*?)\s*Tel[eé]fono:/i)?.[1];
  const dep = plano.match(/Departamento:\s*(.*?)\s*Municipio:/i)?.[1];
  const mun = plano.match(/Municipio:s*(.*?)s*Cant[oó]n:/i)?.[1];
  console.log(`FIEH: departamento «${dep}», municipio «${mun}», nacionalidad «${nac}» →`, resolverResidencia(dep ?? "", nac ?? "", mun ?? ""));
  assert.ok(nac, "se lee la nacionalidad");
}
console.log("OK");
