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
const { fechaNavidena, visitaDePrueba } = modulo.exports;

// La temporada empieza y termina a medianoche del hospital, no de UTC.
assert.equal(fechaNavidena(new Date("2026-12-01T05:59:59Z")), null);
assert.equal(fechaNavidena(new Date("2026-12-01T06:00:00Z")), "2026-12-01");
assert.equal(fechaNavidena(new Date("2027-01-01T05:59:59Z")), "2026-12-31");
assert.equal(fechaNavidena(new Date("2027-01-01T06:00:00Z")), null);
assert.equal(fechaNavidena(new Date("2027-12-15T18:00:00Z")), "2027-12-15");

// Banner: cada vez que se abre entra uno de los cinco, sin repetir al anterior;
// con la esfera fuera, siempre el Grinch que la devuelve.
const { claveBanner, leerRecuerdo, visitaDelBanner, recuerdoTras, VISITANTES_BANNER, DURACION_VISITA_MS } = modulo.exports;
assert.deepEqual([...VISITANTES_BANNER], ["grinch", "jack", "santa", "reno", "muneco"]);
assert.equal(claveBanner("usuario-a"), "esdomed:navidad:v2:usuario-a");
assert.notEqual(claveBanner("usuario-a"), claveBanner("usuario-b"));
const vacio = { anterior: null, robada: false };
assert.deepEqual(leerRecuerdo(null), vacio);
assert.deepEqual(leerRecuerdo("no es json{"), vacio);
assert.deepEqual(leerRecuerdo("2026-12-01"), vacio);
assert.deepEqual(leerRecuerdo(JSON.stringify({ anterior: "otro", robada: "si" })), vacio);
assert.deepEqual(leerRecuerdo(JSON.stringify(recuerdoTras("grinch"))), { anterior: "grinch", robada: true });
assert.deepEqual(recuerdoTras("devolucion"), { anterior: "grinch", robada: false });
assert.deepEqual(recuerdoTras("jack"), { anterior: "jack", robada: false });
for (const azar of [0, 0.5, 0.999]) assert.equal(visitaDelBanner({ anterior: "santa", robada: true }, azar), "devolucion");
for (const azar of [-1, NaN, Infinity, 1]) assert.ok(VISITANTES_BANNER.includes(visitaDelBanner(vacio, azar)));
const conteoBanner = Object.fromEntries(VISITANTES_BANNER.map((v) => [v, 0]));
let recuerdo = vacio;
// Azar con semilla (mulberry32): la misma corrida en cada ejecución.
let semilla = 2026;
const azar = () => {
  semilla = (semilla + 0x6d2b79f5) | 0;
  let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
for (let i = 0; i < 5000; i++) {
  const visita = visitaDelBanner(recuerdo, azar());
  if (recuerdo.robada) assert.equal(visita, "devolucion");
  else {
    assert.notEqual(visita, recuerdo.anterior);
    conteoBanner[visita]++;
  }
  recuerdo = recuerdoTras(visita);
}
for (const [quien, n] of Object.entries(conteoBanner)) assert.ok(n > 600, quien + " salió " + n + " veces");
for (const v of VISITANTES_BANNER) assert.ok(DURACION_VISITA_MS[v] >= 4000 && DURACION_VISITA_MS[v] <= 6000);

// Las vistas previas requieren administrador o desarrollo.
assert.equal(visitaDePrueba("?jack=1", true), "jack");
assert.equal(visitaDePrueba("?grinch=1", true), "grinch");
assert.equal(visitaDePrueba("?santa=1", true), "santa");
assert.equal(visitaDePrueba("?reno=1", true), "reno");
assert.equal(visitaDePrueba("?muneco=1", true), "muneco");
assert.equal(visitaDePrueba("?jack=1", false), null);
assert.equal(visitaDePrueba("?muneco=1", false), null);
assert.equal(visitaDePrueba("", true), null);
assert.equal(visitaDePrueba("?jack=0", true), null);
assert.equal(visitaDePrueba("?grinch=1&jack=1", true), "jack");

// Pantalla de llamados: tras cada llamado entra uno de los tres, al azar.
const { visitaTrasLlamado, quienEsLaVisita, CALMA_TRAS_LLAMADO_MS, REPOSO_ENTRE_VISITAS_MS } = modulo.exports;
assert.equal(CALMA_TRAS_LLAMADO_MS, 10_000);
// Sin llamados, uno cada 30 s; nunca antes de la calma que sigue a un llamado.
assert.equal(REPOSO_ENTRE_VISITAS_MS, 30_000);
assert.ok(REPOSO_ENTRE_VISITAS_MS > CALMA_TRAS_LLAMADO_MS);
// El mismo llamado da el mismo visitante en cualquier pantalla.
assert.equal(visitaTrasLlamado("cita-1#123", null, false), visitaTrasLlamado("cita-1#123", null, false));
// Con la esfera fuera, el Grinch siempre vuelve a colgarla.
for (const anterior of [null, "robo", "santa", "reno"]) {
  assert.equal(visitaTrasLlamado("x#" + anterior, anterior, true), "devolucion");
}
const conteo = { robo: 0, santa: 0, reno: 0 };
let anterior = null;
let esferaFuera = false;
for (let i = 0; i < 3000; i++) {
  const visita = visitaTrasLlamado("cita-" + i + "#" + (1_796_000_000_000 + i * 37_000), anterior, esferaFuera);
  assert.ok(["robo", "devolucion", "santa", "reno"].includes(visita));
  // Nunca repite al de la vez anterior (salvo el Grinch que vuelve a devolver la esfera).
  if (anterior && visita !== "devolucion") assert.notEqual(quienEsLaVisita(visita), quienEsLaVisita(anterior));
  if (visita !== "devolucion") conteo[visita]++;
  esferaFuera = visita === "robo";
  anterior = visita;
}
// Los tres salen, más o menos parejo.
for (const [quien, n] of Object.entries(conteo)) assert.ok(n > 500, quien + " salió " + n + " veces");

console.log("Navidad: temporada, visita del banner en cada entrada (cinco personajes, el Grinch devuelve la esfera), vistas previas y visita al azar tras cada llamado en la pantalla correctos.");
