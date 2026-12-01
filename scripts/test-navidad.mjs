// node scripts/test-navidad.mjs
// Temporada, reparto de visitas, límite compartido y modos de prueba.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const fuente = readFileSync(new URL("../src/lib/navidad.ts", import.meta.url), "utf8");
const js = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const modulo = { exports: {} };
new Function("exports", "module", js)(modulo.exports, modulo);
const { fechaNavidena, claveNavidad, sortearVisitaNavidena, visitaDePrueba, PROBABILIDAD_VISITA_NAVIDENA } = modulo.exports;

// La temporada empieza y termina a medianoche del hospital, no de UTC.
assert.equal(fechaNavidena(new Date("2026-12-01T05:59:59Z")), null);
assert.equal(fechaNavidena(new Date("2026-12-01T06:00:00Z")), "2026-12-01");
assert.equal(fechaNavidena(new Date("2027-01-01T05:59:59Z")), "2026-12-31");
assert.equal(fechaNavidena(new Date("2027-01-01T06:00:00Z")), null);
assert.equal(fechaNavidena(new Date("2027-12-15T18:00:00Z")), "2027-12-15");

const hoy = "2026-12-01";
assert.equal(sortearVisitaNavidena(hoy, null, null, 0), "grinch");
assert.equal(sortearVisitaNavidena(hoy, null, null, 0.039), "grinch");
assert.equal(sortearVisitaNavidena(hoy, null, null, 0.04), "jack");
assert.equal(sortearVisitaNavidena(hoy, null, null, 0.079), "jack");
assert.equal(sortearVisitaNavidena(hoy, null, null, PROBABILIDAD_VISITA_NAVIDENA), null);

// El 8 % total no se duplica al añadir al segundo personaje.
const reparto = { grinch: 0, jack: 0, ninguna: 0 };
for (let i = 0; i < 1000; i++) {
  reparto[sortearVisitaNavidena(hoy, null, null, i / 1000) ?? "ninguna"]++;
}
assert.deepEqual(reparto, { grinch: 40, jack: 40, ninguna: 920 });

// Una visita de cualquiera bloquea a ambos; tampoco hay nuevos sorteos al navegar.
for (const azar of [0.02, 0.06]) {
  assert.equal(sortearVisitaNavidena(hoy, hoy, null, azar), null);
  assert.equal(sortearVisitaNavidena(hoy, null, hoy, azar), null);
  assert.equal(sortearVisitaNavidena(null, null, null, azar), null);
}
for (const azar of [-1, NaN, Infinity, 1]) {
  assert.equal(sortearVisitaNavidena(hoy, null, null, azar), null);
}
assert.equal(sortearVisitaNavidena("2026-12-02", hoy, hoy, 0.06), "jack");
// Mantener la clave anterior conserva las visitas del Grinch ya registradas.
assert.equal(claveNavidad("usuario-a"), "esdomed:navidad:v1:usuario-a");
assert.notEqual(claveNavidad("usuario-a"), claveNavidad("usuario-b"));

// Las pruebas requieren administrador o desarrollo y conservan la URL del Grinch.
assert.equal(visitaDePrueba("?jack=1", true), "jack");
assert.equal(visitaDePrueba("?grinch=1", true), "grinch");
assert.equal(visitaDePrueba("?jack=1", false), null);
assert.equal(visitaDePrueba("?grinch=1", false), null);
assert.equal(visitaDePrueba("", true), null);
assert.equal(visitaDePrueba("?jack=0", true), null);
assert.equal(visitaDePrueba("?grinch=1&jack=1", true), "jack");

// Lo que dejó la visita se recuerda solo ese día y en una clave aparte.
const { claveVisitante, anotarVisita, visitaAnotada } = modulo.exports;
assert.equal(claveVisitante("usuario-a"), "esdomed:navidad:v1:usuario-a:visitante");
assert.notEqual(claveVisitante("usuario-a"), claveNavidad("usuario-a"));
assert.equal(visitaAnotada(anotarVisita(hoy, "grinch"), hoy), "grinch");
assert.equal(visitaAnotada(anotarVisita(hoy, "jack"), hoy), "jack");
assert.equal(visitaAnotada(anotarVisita(hoy, "jack"), "2026-12-02"), null);
assert.equal(visitaAnotada(null, hoy), null);
assert.equal(visitaAnotada(hoy, hoy), null);
assert.equal(visitaAnotada(hoy + "|otro", hoy), null);
assert.equal(visitaAnotada(anotarVisita(hoy, "jack"), null), null);

console.log("Navidad: temporada, reparto 4 % / 4 %, limite compartido, recuerdo de la visita y vistas previas correctos.");
