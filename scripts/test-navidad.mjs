// node scripts/test-navidad.mjs
// Fecha del hospital, sorteo y límites sin Firebase ni reloj del equipo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const fuente = readFileSync(new URL("../src/lib/navidad.ts", import.meta.url), "utf8");
const js = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const modulo = { exports: {} };
new Function("exports", "module", js)(modulo.exports, modulo);
const { fechaNavidena, claveNavidad, sortearGrinch, PROBABILIDAD_GRINCH } = modulo.exports;

// Aún es noviembre en El Salvador, aunque UTC ya marque diciembre.
assert.equal(fechaNavidena(new Date("2026-12-01T05:59:59Z")), null);
assert.equal(fechaNavidena(new Date("2026-12-01T06:00:00Z")), "2026-12-01");
// La decoración termina al llegar enero en el hospital.
assert.equal(fechaNavidena(new Date("2027-01-01T05:59:59Z")), "2026-12-31");
assert.equal(fechaNavidena(new Date("2027-01-01T06:00:00Z")), null);
assert.equal(fechaNavidena(new Date("2027-12-15T18:00:00Z")), "2027-12-15");
assert.equal(fechaNavidena(new Date("2026-07-15T18:00:00Z")), null);

const hoy = "2026-12-01";
assert.equal(sortearGrinch(hoy, null, null, 0), true);
assert.equal(sortearGrinch(hoy, null, null, PROBABILIDAD_GRINCH - 0.001), true);
assert.equal(sortearGrinch(hoy, null, null, PROBABILIDAD_GRINCH), false);
assert.equal(sortearGrinch(hoy, null, null, 0.99), false);
// Ni una recarga/navegación ni otra pestaña deben dar una segunda visita.
assert.equal(sortearGrinch(hoy, hoy, null, 0), false);
assert.equal(sortearGrinch(hoy, null, hoy, 0), false);
assert.equal(sortearGrinch(null, null, null, 0), false);
assert.equal(sortearGrinch(hoy, null, null, -1), false);
assert.equal(sortearGrinch(hoy, null, null, NaN), false);
// El día siguiente vuelve a ser elegible y las cuentas no comparten su límite.
assert.equal(sortearGrinch("2026-12-02", hoy, hoy, 0), true);
assert.notEqual(claveNavidad("usuario-a"), claveNavidad("usuario-b"));

console.log("Navidad: fecha, probabilidad y limites verificados.");
