// Prueba de cómo se ordenan los trámites propios (src/lib/tramites/misTramites.ts), sin Firebase.
// Uso: node scripts/test-mis-tramites.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function cargar(ruta, modulos) {
  const fuente = readFileSync(new URL(ruta, import.meta.url), "utf8");
  const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const modulo = { exports: {} };
  const req = (nombre) => {
    if (nombre in modulos) return modulos[nombre];
    throw new Error(`módulo no previsto: ${nombre}`);
  };
  new Function("exports", "module", "require", js)(modulo.exports, modulo, req);
  return modulo.exports;
}

const helpers = { toDate: (v) => (v instanceof Date ? v : v ? new Date(v) : undefined) };
const horarios = cargar("../src/lib/esdomed/horarios.ts", {});
const permisosPlan = cargar("../src/lib/esdomed/permisos-plan.ts", {
  "@/lib/firestoreMeter": {},
  "@/lib/firebase": {},
  "@/lib/esdomed/horarios": horarios,
  "@/lib/pacientes/helpers": helpers,
});
const m = cargar("../src/lib/tramites/misTramites.ts", {
  "@/lib/pacientes/helpers": helpers,
  "@/lib/esdomed/permisos-plan": permisosPlan,
  "@/lib/tramitesPersonal": cargar("../src/lib/tramitesPersonal.ts", {}),
});

const AHORA = new Date(2026, 11, 16, 10, 0);
const f = (mes, d, h = 7, anio = 2026) => new Date(anio, mes - 1, d, h);
const A1 = "A1_permiso_con_goce";
const permiso = (estado, inicio, fin, extra = {}) => ({ categoria: A1, estado, creadoEn: f(12, 1), fechaInicio: inicio, fechaFin: fin, horas: 8, ...extra });
const grupo = (t) => m.grupoDeTramite(t, AHORA);
const reclamo = { periodo: "2026-11", dias: [{ fecha: "2026-11-12" }] };

// Qué va en cada grupo
assert.equal(grupo(permiso("pendiente", f(12, 21), f(12, 21, 15))), "revision");
assert.equal(grupo(permiso("pendiente", f(11, 2), f(11, 2, 15))), "revision", "un pendiente viejo sigue en revisión");
assert.equal(grupo(permiso("aprobado", f(12, 21), f(12, 21, 15))), "proximo");
assert.equal(grupo(permiso("aprobado", f(12, 16), f(12, 16, 15))), "proximo", "el de hoy que no ha terminado");
assert.equal(grupo(permiso("aprobado", f(12, 15), f(12, 15, 15))), "historial");
assert.equal(grupo(permiso("anulado", f(12, 21), f(12, 21, 15))), "historial");
assert.equal(grupo({ categoria: "A3_enfermedad", estado: "subido", creadoEn: f(12, 15), documentoUrl: "x" }), "historial");
assert.equal(grupo({ categoria: "E_inconsistencias_marcacion", estado: "subido", creadoEn: f(10, 1), reclamoMarcacion: reclamo }), "accion", "falta la foto, sin importar cuándo");
assert.equal(grupo({ categoria: "E_inconsistencias_marcacion", estado: "subido", creadoEn: f(10, 1), reclamoMarcacion: reclamo, documentos: [{ url: "x", nombre: "x" }] }), "historial");

// Rechazados: arriba hasta que pase el permiso, y nunca menos de 15 días desde la respuesta
assert.equal(grupo(permiso("rechazado", f(12, 30), f(12, 30, 15), { revisadoEn: f(11, 1) })), "accion", "el permiso aún no llega");
assert.equal(grupo(permiso("rechazado", f(11, 27), f(11, 27, 15), { revisadoEn: f(12, 10) })), "accion", "diferido recién rechazado");
assert.equal(grupo(permiso("rechazado", f(11, 27), f(11, 27, 15), { revisadoEn: f(11, 28) })), "historial");
assert.equal(grupo({ categoria: "A4_compensatorio", estado: "rechazado", creadoEn: f(8, 1) }), "historial", "sin fechas ni revisión");

// Nada se pierde ni se repite, y cada grupo va en su orden
const lista = [
  permiso("aprobado", f(12, 28), f(12, 28, 15), { id: "p2" }),
  permiso("aprobado", f(12, 18), f(12, 18, 15), { id: "p1" }),
  permiso("aprobado", f(10, 5), f(10, 5, 15), { id: "h2" }),
  permiso("aprobado", f(11, 5), f(11, 5, 15), { id: "h1" }),
  { id: "h3", categoria: "A3_enfermedad", estado: "subido", creadoEn: f(10, 2), documentoUrl: "x" },
  permiso("pendiente", f(12, 21), f(12, 21, 15), { id: "r1" }),
];
const g = m.agruparMisTramites(lista, AHORA);
const ids = (l) => l.map((t) => t.id).join();
assert.equal(ids(g.proximos), "p1,p2", "el más cercano primero");
assert.equal(ids(g.historial), "h1,h2,h3", "el más reciente primero");
assert.equal(g.accion.length + g.revision.length + g.proximos.length + g.historial.length, lista.length);
const meses = m.mesesDeHistorial(g.historial);
assert.deepEqual(meses.map((x) => [x.periodo, x.tramites.length]), [["2026-11", 1], ["2026-10", 2]]);
assert.equal(m.primerosMeses(meses, 1).length, 1);
assert.equal(m.primerosMeses(meses, 2).length, 2, "los meses no se parten");
assert.equal(m.primerosMeses(meses, 99).length, 2);
assert.deepEqual(m.primerosMeses([], 5), []);

// Fechas
const dias = (a, b) => m.diasDePermiso({ fechaInicio: a, fechaFin: b }, AHORA);
assert.equal(dias(f(12, 21), f(12, 21, 15)), "lun 21 dic");
assert.equal(dias(f(12, 18), f(12, 19)), "vie 18 dic", "un turno de 24 h es el día de entrada");
assert.equal(dias(f(12, 17), f(12, 23, 15)), "jue 17 – mié 23 dic");
assert.equal(dias(f(12, 30), f(1, 4, 15, 2027)), "mié 30 dic – lun 4 ene 2027");
assert.equal(dias(undefined, undefined), "");

// Familias del filtro
assert.equal(m.familiaDeTramite({ categoria: "A4_compensatorio" }), "permisos");
assert.equal(m.familiaDeTramite({ categoria: "E_inconsistencias_marcacion" }), "marcacion");
assert.equal(m.familiaDeTramite({ categoria: "A3_enfermedad" }), "otros");

console.log("Mis trámites: todo bien.");
