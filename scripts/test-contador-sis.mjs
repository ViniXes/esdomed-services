// node scripts/test-contador-sis.mjs
// Globo de "Solicitudes SIS": conteo por rol, detección de llegadas y qué se anuncia.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const fuente = readFileSync(new URL("../src/lib/solicitudesSisResumen.ts", import.meta.url), "utf8");
const js = ts.transpileModule(fuente, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const modulo = { exports: {} };
new Function("exports", "module", js)(modulo.exports, modulo);
const {
  DOC_RESUMEN_SIS, CAMPO_LLEGADA, veReposicionesSis, conteoDelResumen, pendientesParaRol,
  llegadasDelResumen, hayLlegadaNueva, solicitudesPorAvisar, avisoDeSolicitudSis, cambiaPendientes,
  esPosterior, decidirEscrituraResumen,
} = modulo.exports;

// Un Timestamp de Firestore, tal como llega al navegador.
const marca = (iso) => ({ toMillis: () => Date.parse(iso) });
const ms = (iso) => Date.parse(iso);

// El resumen vive donde el menú puede escucharlo sin reglas nuevas.
assert.deepEqual({ ...DOC_RESUMEN_SIS }, { coleccion: "configuracion", id: "solicitudes_sis" });

// Quién cuenta las reposiciones de firma.
assert.equal(veReposicionesSis("admin"), true);
assert.equal(veReposicionesSis("asistente_esdomed"), true);
assert.equal(veReposicionesSis("medico_licenciado_dimes"), false);
assert.equal(veReposicionesSis(undefined), false);

// Conteo: tolera que el documento falte o traiga basura.
assert.deepEqual(conteoDelResumen(undefined), { usuarios: 0, reposiciones: 0 });
assert.deepEqual(conteoDelResumen({ usuarios: 23, reposiciones: 2 }), { usuarios: 23, reposiciones: 2 });
assert.deepEqual(conteoDelResumen({ usuarios: "x", reposiciones: -4 }), { usuarios: 0, reposiciones: 0 });
assert.equal(pendientesParaRol({ usuarios: 23, reposiciones: 2 }, true), 25);
assert.equal(pendientesParaRol({ usuarios: 23, reposiciones: 2 }, false), 23); // DIMES

// Llegadas: cada tipo con su hora; a DIMES no le llegan reposiciones.
const resumen = {
  usuarios: 23, reposiciones: 0,
  [CAMPO_LLEGADA.usuario]: marca("2026-12-03T15:00:00Z"),
  [CAMPO_LLEGADA.reposicion_llave]: marca("2026-12-01T10:00:00Z"),
  actualizadoEn: marca("2026-12-03T16:00:00Z"),
};
assert.deepEqual(llegadasDelResumen(resumen, true), { usuario: ms("2026-12-03T15:00:00Z"), reposicion_llave: ms("2026-12-01T10:00:00Z") });
assert.deepEqual(llegadasDelResumen(resumen, false), { usuario: ms("2026-12-03T15:00:00Z"), reposicion_llave: 0 });
// Si falta la hora de llegada, vale la del resumen: nada anterior se anuncia.
assert.deepEqual(
  llegadasDelResumen({ usuarios: 1, actualizadoEn: marca("2026-12-03T16:00:00Z") }, true),
  { usuario: ms("2026-12-03T16:00:00Z"), reposicion_llave: ms("2026-12-03T16:00:00Z") },
);
assert.deepEqual(llegadasDelResumen(undefined, true), { usuario: 0, reposicion_llave: 0 });

// Un cambio de estado (el conteo baja, las horas de llegada no se mueven) no es una llegada.
const antes = llegadasDelResumen(resumen, true);
assert.equal(hayLlegadaNueva(antes, antes), false);
assert.equal(hayLlegadaNueva(antes, llegadasDelResumen({ ...resumen, usuarios: 22, actualizadoEn: marca("2026-12-03T17:00:00Z") }, true)), false);
// Entra una solicitud de usuario, o una reposición.
assert.equal(hayLlegadaNueva(antes, llegadasDelResumen({ ...resumen, [CAMPO_LLEGADA.usuario]: marca("2026-12-03T17:00:00Z") }, true)), true);
assert.equal(hayLlegadaNueva(antes, llegadasDelResumen({ ...resumen, [CAMPO_LLEGADA.reposicion_llave]: marca("2026-12-03T17:00:00Z") }, true)), true);
// Una reposición nueva no despierta a DIMES.
const antesDimes = llegadasDelResumen(resumen, false);
assert.equal(hayLlegadaNueva(antesDimes, llegadasDelResumen({ ...resumen, [CAMPO_LLEGADA.reposicion_llave]: marca("2026-12-03T17:00:00Z") }, false)), false);

// Qué se anuncia: solo lo creado después de la última llegada conocida de su tipo.
const lista = [
  { id: "nueva2", nombre: "B", servicio: "UCI", creadoEn: "2026-12-03T17:05:00.000Z", tipo: "usuario" },
  { id: "nueva1", nombre: "A", servicio: "", creadoEn: "2026-12-03T17:01:00.000Z", tipo: "usuario" },
  { id: "vieja", nombre: "C", servicio: "Cirugía", creadoEn: "2026-10-05T14:00:00.000Z", tipo: "usuario" },
  { id: "repo-vieja", nombre: "D", servicio: "", creadoEn: "2026-11-30T09:00:00.000Z", tipo: "reposicion_llave" },
  { id: "repo-nueva", nombre: "E", servicio: "Medicina / UCI", creadoEn: "2026-12-03T17:02:00.000Z", tipo: "reposicion_llave" },
  { id: "sin-fecha", nombre: "F", servicio: "", creadoEn: null, tipo: "usuario" },
];
// De la más vieja a la más nueva; las pendientes de octubre no vuelven a sonar.
assert.deepEqual(solicitudesPorAvisar(lista, antes, new Set()).map((s) => s.id), ["nueva1", "repo-nueva", "nueva2"]);
// Lo ya anunciado no se repite (dos cambios seguidos del resumen).
assert.deepEqual(solicitudesPorAvisar(lista, antes, new Set(["nueva1", "repo-nueva"])).map((s) => s.id), ["nueva2"]);
// Con el punto de partida ya al día no hay nada que anunciar.
const despues = { usuario: ms("2026-12-03T17:05:00Z"), reposicion_llave: ms("2026-12-03T17:02:00Z") };
assert.deepEqual(solicitudesPorAvisar(lista, despues, new Set()), []);
// Un tipo desconocido o una lista vacía no rompen.
assert.deepEqual(solicitudesPorAvisar([{ id: "x", nombre: "", servicio: "", creadoEn: "2026-12-03T18:00:00Z", tipo: "otro" }], antes, new Set()), []);
assert.deepEqual(solicitudesPorAvisar([], antes, new Set()), []);

// Texto del aviso: el de siempre.
assert.deepEqual(avisoDeSolicitudSis(lista[0]), { titulo: "Nueva solicitud de usuario SIS", mensaje: "B · UCI" });
assert.deepEqual(avisoDeSolicitudSis(lista[1]), { titulo: "Nueva solicitud de usuario SIS", mensaje: "A · Servicio sin indicar" });
assert.deepEqual(avisoDeSolicitudSis(lista[4]), { titulo: "Nueva reposición de firma médica", mensaje: "E · Medicina / UCI" });

// Solo se recuenta cuando una solicitud entra o sale de "pendiente".
assert.equal(cambiaPendientes("pendiente", "creado"), true);
assert.equal(cambiaPendientes("pendiente", "en_proceso"), true);
assert.equal(cambiaPendientes("rechazado", "pendiente"), true);
assert.equal(cambiaPendientes("pendiente", "pendiente"), false); // solo cambió la nota
assert.equal(cambiaPendientes("en_proceso", "creado"), false);
assert.equal(cambiaPendientes(undefined, "creado"), false);

// ── Publicación del resumen: un conteo más viejo nunca pisa a uno más nuevo ──
const t = (seconds, nanoseconds = 0) => ({ seconds, nanoseconds });
assert.equal(esPosterior(t(10, 5), t(10, 4)), true);
assert.equal(esPosterior(t(10, 4), t(10, 4)), false);
assert.equal(esPosterior(t(9, 999), t(10, 0)), false);
assert.equal(esPosterior(t(11, 0), t(10, 999)), true);

const caso = {
  existe: true, publicado: { usuarios: 5, reposiciones: 0 }, contadoEn: t(100),
  conteo: { usuarios: 6, reposiciones: 0 }, leidoEn: t(101), llegada: false, cambio: true,
};
// Aún no existe: se crea con el conteo.
assert.equal(decidirEscrituraResumen({ ...caso, existe: false, contadoEn: undefined }), "conteo");
// Conteo más nuevo y distinto: se escribe.
assert.equal(decidirEscrituraResumen(caso), "conteo");
// Conteo más viejo (o del mismo instante): no pisa; la llegada sí se anota, para que el menú avise.
assert.equal(decidirEscrituraResumen({ ...caso, leidoEn: t(99) }), "nada");
assert.equal(decidirEscrituraResumen({ ...caso, leidoEn: t(100) }), "nada");
assert.equal(decidirEscrituraResumen({ ...caso, leidoEn: t(99), llegada: true }), "llegada");
// Mismo número pero más nuevo: tras un cambio real se deja constancia; al solo comprobar no se escribe.
const mismoNumero = { ...caso, conteo: { usuarios: 5, reposiciones: 0 } };
assert.equal(decidirEscrituraResumen(mismoNumero), "conteo");
assert.equal(decidirEscrituraResumen({ ...mismoNumero, cambio: false }), "nada");
assert.equal(decidirEscrituraResumen({ ...mismoNumero, cambio: false, llegada: true }), "conteo");
// Comprobar (sin cambio) sí corrige un número desfasado.
assert.equal(decidirEscrituraResumen({ ...caso, cambio: false }), "conteo");
// Un resumen sin `contadoEn` se trata como más viejo.
assert.equal(decidirEscrituraResumen({ ...caso, contadoEn: undefined }), "conteo");

// Simulación: varios cambios seguidos; cada uno cuenta en algún momento después
// de ocurrir y las escrituras llegan en CUALQUIER orden. Al final el resumen
// debe traer el número real. `ingenuo` (gana el último en escribir) sirve de
// control: con él, algún orden deja el número mal.
function permutaciones(lista) {
  if (lista.length <= 1) return [lista];
  return lista.flatMap((x, i) => permutaciones([...lista.slice(0, i), ...lista.slice(i + 1)]).map((resto) => [x, ...resto]));
}
function combinaciones(opciones, largo) {
  return largo === 0 ? [[]] : combinaciones(opciones, largo - 1).flatMap((c) => opciones.map((o) => [...c, o]));
}
function simular(deltas, retrasos, orden, ingenuo) {
  const inicial = 5;
  const momento = (i) => 10 * (i + 1); // el cambio i ocurre en 10, 20, 30…
  const realEn = (instante) => inicial + deltas.reduce((s, d, i) => s + (momento(i) <= instante ? d : 0), 0);
  // Cada cambio cuenta `retraso` después de ocurrir: puede ver ya los cambios siguientes.
  const publicaciones = deltas.map((_, i) => {
    const leido = momento(i) + retrasos[i];
    return { conteo: { usuarios: realEn(leido), reposiciones: 0 }, leidoEn: t(leido) };
  });
  let doc = { existe: true, publicado: { usuarios: inicial, reposiciones: 0 }, contadoEn: t(1) };
  for (const i of orden) {
    const p = publicaciones[i];
    const escritura = ingenuo ? "conteo" : decidirEscrituraResumen({ ...doc, conteo: p.conteo, leidoEn: p.leidoEn, llegada: false, cambio: true });
    if (escritura === "conteo") doc = { existe: true, publicado: p.conteo, contadoEn: p.leidoEn };
  }
  return { publicado: doc.publicado.usuarios, real: realEn(Infinity) };
}
let simulaciones = 0;
let malasIngenuo = 0;
for (const deltas of [[1, 1, 1, 1], [1, -1, 1, -1], [1, -1, -1, 1], [-1, 1, 1, -1], [1, 1, -1, -1]]) {
  const indices = deltas.map((_, i) => i);
  for (const retrasos of combinaciones([1, 12, 27], deltas.length)) {
    for (const orden of permutaciones(indices)) {
      simulaciones += 1;
      const conRegla = simular(deltas, retrasos, orden, false);
      assert.equal(conRegla.publicado, conRegla.real, `desfase con deltas ${deltas}, retrasos ${retrasos}, orden ${orden}`);
      const sinRegla = simular(deltas, retrasos, orden, true);
      if (sinRegla.publicado !== sinRegla.real) malasIngenuo += 1;
    }
  }
}
assert.ok(malasIngenuo > 0, "el control ingenuo debería desfasarse en algún orden");

console.log(`OK: contador de solicitudes SIS (${simulaciones} simulaciones de escrituras en desorden; sin la regla se desfasan ${malasIngenuo})`);
