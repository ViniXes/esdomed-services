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

// Pantalla de llamados: una visita por tramo, con horario fijo para todos los equipos.
const {
  visitaDePantalla, esferaFueraEnPantalla,
  TRAMO_VISITA_PANTALLA_MIN, ROBO_PANTALLA_DESDE_MIN, ROBO_PANTALLA_HASTA_MIN, ESFERA_FUERA_MIN,
} = modulo.exports;
const MIN = 60_000;
const TRAMO = TRAMO_VISITA_PANTALLA_MIN * MIN;
const inicio = Math.floor(new Date("2026-12-01T13:00:00Z").getTime() / TRAMO) * TRAMO;
// La devuelve antes de que empiece el tramo siguiente: nunca hay dos visitas encimadas.
assert.ok(ROBO_PANTALLA_HASTA_MIN + ESFERA_FUERA_MIN < TRAMO_VISITA_PANTALLA_MIN);
const robos = [];
for (let i = 0; i < 2000; i++) {
  const t0 = inicio + i * TRAMO;
  const visita = visitaDePantalla(t0);
  // Cualquier momento del tramo da la misma visita (recargar la pantalla no la mueve).
  assert.deepEqual(visitaDePantalla(t0 + TRAMO - 1), visita);
  assert.deepEqual(visitaDePantalla(t0 + Math.floor(TRAMO / 2)), visita);
  assert.ok(visita.robo >= t0 + ROBO_PANTALLA_DESDE_MIN * MIN && visita.robo < t0 + ROBO_PANTALLA_HASTA_MIN * MIN);
  assert.equal(visita.devolucion - visita.robo, ESFERA_FUERA_MIN * MIN);
  assert.ok(visita.devolucion < t0 + TRAMO);
  assert.equal(esferaFueraEnPantalla(visita.robo - 1), false);
  assert.equal(esferaFueraEnPantalla(visita.robo), true);
  assert.equal(esferaFueraEnPantalla(visita.devolucion - 1), true);
  assert.equal(esferaFueraEnPantalla(visita.devolucion), false);
  assert.equal(esferaFueraEnPantalla(t0), false);
  robos.push(visita.robo);
}
// Una visita cada 10 minutos: entre una y la siguiente pasan de 7 a 13, y no cae siempre al mismo minuto.
assert.equal(TRAMO_VISITA_PANTALLA_MIN, 10);
const separaciones = robos.slice(1).map((r, i) => (r - robos[i]) / MIN);
const minimoEntre = TRAMO_VISITA_PANTALLA_MIN - (ROBO_PANTALLA_HASTA_MIN - ROBO_PANTALLA_DESDE_MIN);
const maximoEntre = TRAMO_VISITA_PANTALLA_MIN + (ROBO_PANTALLA_HASTA_MIN - ROBO_PANTALLA_DESDE_MIN);
assert.deepEqual([minimoEntre, maximoEntre], [7, 13]);
assert.ok(separaciones.every((s) => s > minimoEntre && s < maximoEntre));
const minutos = new Set(robos.map((r) => Math.floor((r % TRAMO) / MIN)));
assert.equal(minutos.size, ROBO_PANTALLA_HASTA_MIN - ROBO_PANTALLA_DESDE_MIN);
const promedio = separaciones.reduce((a, b) => a + b, 0) / separaciones.length;
assert.ok(Math.abs(promedio - TRAMO_VISITA_PANTALLA_MIN) < 0.1);

// Invitados de la pantalla: Santa y Rodolfo se turnan, uno por tramo, lejos del Grinch.
const {
  invitadoDePantalla, invitadoPorEntrar,
  DISTANCIA_INVITADO_MIN, ESPERA_INVITADO_MS, DURACION_INVITADO_MS,
} = modulo.exports;
const LEJOS = DISTANCIA_INVITADO_MIN * MIN;
// Aunque espere todo lo que puede y haga la visita completa, no alcanza al Grinch ni al tramo siguiente.
const loMasQueTarda = ESPERA_INVITADO_MS + Math.max(...Object.values(DURACION_INVITADO_MS));
assert.ok(loMasQueTarda < LEJOS);
const cuenta = { santa: 0, reno: 0 };
const antesDelRobo = { si: 0, no: 0 };
const llegadas = new Set();
for (let i = 0; i < 2000; i++) {
  const t0 = inicio + i * TRAMO;
  const { robo, devolucion } = visitaDePantalla(t0);
  const invitado = invitadoDePantalla(t0);
  // El mismo en cualquier momento del tramo y en cualquier equipo.
  assert.deepEqual(invitadoDePantalla(t0 + TRAMO - 1), invitado);
  assert.deepEqual(invitadoDePantalla(t0 + Math.floor(TRAMO / 2)), invitado);
  cuenta[invitado.quien]++;
  // Se turnan: el tramo siguiente es del otro.
  assert.notEqual(invitadoDePantalla(t0 + TRAMO).quien, invitado.quien);
  // Llega dentro de su tramo y termina antes de que empiece el otro.
  assert.ok(invitado.llega >= t0 + MIN);
  assert.ok(invitado.llega + loMasQueTarda < t0 + TRAMO);
  // Nunca coincide con el Grinch: o termina antes del robo o llega después de la devolución.
  const antes = invitado.llega < robo;
  if (antes) assert.ok(invitado.llega + loMasQueTarda < robo);
  else assert.ok(invitado.llega >= devolucion + LEJOS);
  antesDelRobo[antes ? "si" : "no"]++;
  // La esfera está en su sitio mientras el invitado puede entrar.
  assert.equal(esferaFueraEnPantalla(invitado.llega), false);
  assert.equal(esferaFueraEnPantalla(invitado.llega + loMasQueTarda), false);
  // Puede entrar desde su hora y hasta que se acaba la espera.
  assert.equal(invitadoPorEntrar(invitado.llega - 1, invitado.llega), false);
  assert.equal(invitadoPorEntrar(invitado.llega, invitado.llega), true);
  assert.equal(invitadoPorEntrar(invitado.llega + ESPERA_INVITADO_MS - 1, invitado.llega), true);
  assert.equal(invitadoPorEntrar(invitado.llega + ESPERA_INVITADO_MS, invitado.llega), false);
  llegadas.add(Math.floor((invitado.llega - t0) / MIN));
}
assert.deepEqual(cuenta, { santa: 1000, reno: 1000 });
// Usa los dos ratos libres y no cae siempre al mismo minuto.
assert.ok(antesDelRobo.si > 300 && antesDelRobo.no > 300);
assert.ok(llegadas.size >= 6);

console.log("Navidad: temporada, reparto 4 % / 4 %, limite compartido, recuerdo de la visita, vistas previas y horario de la pantalla (Grinch cada 10 min, Santa y Rodolfo por turnos) correctos.");
