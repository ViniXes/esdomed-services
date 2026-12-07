// Prueba de "Personal por día" (src/lib/esdomed/personalPorDia.ts), sin Firebase.
// Uso: node scripts/test-personal-por-dia.mjs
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

const horarios = cargar("../src/lib/esdomed/horarios.ts", {});
const catalogoPlan = cargar("../src/lib/esdomed/catalogo-plan.ts", { "@/lib/esdomed/horarios": horarios });
const calendarioPlan = cargar("../src/lib/esdomed/calendario-plan.ts", {});
const plan = cargar("../src/lib/esdomed/plan.ts", {
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/catalogo-plan": catalogoPlan,
  "@/lib/esdomed/calendario-plan": calendarioPlan,
});
const permisosPlan = cargar("../src/lib/esdomed/permisos-plan.ts", {
  "@/lib/firestoreMeter": {},
  "@/lib/firebase": {},
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/catalogo-plan": catalogoPlan,
  "@/lib/pacientes/helpers": { toDate: (v) => v },
});
const turnosDia = cargar("../src/lib/esdomed/turnos-dia.ts", {
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/permisos-plan": permisosPlan,
  "@/lib/esdomed/catalogo-plan": catalogoPlan,
  "@/lib/esdomed/plan": plan,
});
const { personalDelDia, listaDelDia, filasExcelDelDia, notasPersona, textoSituacion, ENCABEZADO_EXCEL } = cargar("../src/lib/esdomed/personalPorDia.ts", {
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/plan": plan,
  "@/lib/esdomed/turnos-dia": turnosDia,
});

// Un mes con las celdas indicadas por día ({ 1: "TH34", ... }); lo demás, descanso.
const celdas = (dias, mapa) => Array.from({ length: dias }, (_, i) => mapa[i + 1] ?? "");
const fila = (nombre, grupo, mapa, extra = {}, dias = 31) => ({
  uid: nombre.toLowerCase(), codigoMarcacion: `X-${nombre.slice(0, 3).toUpperCase()}`, nombre, puesto: "Auxiliar",
  grupo, asignaciones: celdas(dias, mapa), ...extra,
});

const diciembre = {
  periodo: "2026-12", anio: 2026, mes: 12,
  filas: [
    fila("Ana", "Grupo 1", { 7: "TH34", 6: "TH34" }),           // 24 h dos días seguidos
    fila("Beto", "Grupo 1", { 6: "TH34" }),                      // termina el 7 a las 7 am: no entra el 7
    fila("Carla", "Grupo 1", { 7: "PER" }, { permisos: [{ dia: 7, tramiteId: "t1", horas: 24, parcial: false, codigoTurno: "TH34" }] }),
    fila("Dario", "Grupo 1", { 7: "TH22" }),                     // 7 pm → 7 am: entra tarde
    fila("Elena", "Grupo 2", { 7: "" }),
    fila("Fabio", "Administrativo", { 7: "AD1" }, { permisos: [{ dia: 7, tramiteId: "t2", horas: 4, parcial: true, codigoTurno: "AD1" }] }),
    fila("Gina", "Administrativo", { 7: "VAC" }, { vacaciones: [{ dia: 7, codigoTurno: "AD1" }] }),
    fila("Hugo", "", { 7: "MA2" }),
    fila("Iris", "Grupo 2", { 6: "TH22", 7: "INC" }),             // termina el 7 y luego incapacidad
    fila("Juan", "Equipo de emergencia", { 7: "ASU" }),
  ],
};

const dia7 = personalDelDia({ "2026-12": diciembre }, new Date(2026, 11, 7));
assert.equal(dia7.hayPlan, true);
assert.deepEqual(dia7.grupos.map((g) => g.grupo), ["Administrativo", "Grupo 1", "Grupo 2", "Equipo de emergencia", ""]);
// Cada persona en una sola sección: suman el plan.
assert.deepEqual(dia7.totales, { personas: 10, deTurno: 4, ausentes: 3, permisoPorHoras: 1, descansan: 3 });

const g1 = dia7.grupos.find((g) => g.grupo === "Grupo 1");
// De turno por hora de entrada (Ana 7 am, Dario 7 pm), luego ausencias y descansos.
assert.deepEqual(g1.personas.map((p) => [p.fila.nombre, p.seccion]), [
  ["Ana", "turno"], ["Dario", "turno"], ["Carla", "ausencia"], ["Beto", "descanso"],
]);
assert.equal(g1.deTurno, 2);
assert.equal(g1.ausentes, 1);

// Solo cuenta el turno que empieza ese día: el de ayer que termina en la mañana no.
const ana = g1.personas[0];
assert.equal("turnoAnterior" in ana, false);
assert.deepEqual(notasPersona(ana), ["Sale al día siguiente a las 7:00 am"]);
assert.equal(g1.personas.find((p) => p.fila.nombre === "Beto").seccion, "descanso");
const iris = dia7.grupos.find((g) => g.grupo === "Grupo 2").personas.find((p) => p.fila.nombre === "Iris");
assert.equal(iris.seccion, "ausencia");
assert.equal(textoSituacion(iris), "Incapacidad");

const carla = g1.personas.find((p) => p.fila.nombre === "Carla");
assert.equal(carla.turnoCubierto?.codigo, "TH34", "el permiso completo dice qué turno no se cubre");
assert.equal(textoSituacion(carla), "Permiso");

const adm = dia7.grupos.find((g) => g.grupo === "Administrativo");
const fabio = adm.personas.find((p) => p.fila.nombre === "Fabio");
assert.equal(fabio.seccion, "turno");
assert.ok(notasPersona(fabio).includes("Permiso de 4 h"));
const gina = adm.personas.find((p) => p.fila.nombre === "Gina");
assert.equal(gina.turnoCubierto?.codigo, "AD1");
assert.equal(textoSituacion(gina), "Vacaciones");

// El asueto cuenta como descanso, no como ausencia.
const juan = dia7.grupos.find((g) => g.grupo === "Equipo de emergencia").personas[0];
assert.equal(juan.seccion, "descanso");
assert.equal(textoSituacion(juan), "Asueto");

// Lista sin grupos: todos los que entran por hora de entrada, sin importar el grupo;
// a la misma hora (Ana y Hugo, 7 am), en el orden del plan: sin grupo va al final.
const lista = listaDelDia(dia7);
assert.equal(lista.length, 10);
assert.deepEqual(lista.filter((p) => p.seccion === "turno").map((p) => p.fila.nombre), ["Ana", "Hugo", "Fabio", "Dario"]);
assert.deepEqual(lista.filter((p) => p.seccion === "ausencia").map((p) => p.fila.nombre), ["Gina", "Carla", "Iris"]);
assert.deepEqual(lista.map((p) => p.seccion), [...Array(4).fill("turno"), ...Array(3).fill("ausencia"), ...Array(3).fill("descanso")]);

// Sin plan del mes.
const enero = personalDelDia({ "2026-12": diciembre }, new Date(2027, 0, 5));
assert.equal(enero.hayPlan, false);
assert.equal(enero.periodo, "2027-01");
assert.equal(enero.grupos.length, 0);
assert.deepEqual(listaDelDia(enero), []);

// Excel: en el orden de la vista, con el grupo de cada quien.
const excel = filasExcelDelDia(lista);
assert.equal(excel.length, 10);
assert.ok(excel.every((r) => r.length === ENCABEZADO_EXCEL.length));
assert.deepEqual(excel[1].slice(0, 2), ["Sin grupo", "Hugo"]);
assert.deepEqual(excel.find((r) => r[1] === "Ana").slice(4, 9), ["De turno", "TH34", "7:00 am", "7:00 am", 24]);
const filaCarla = excel.find((r) => r[1] === "Carla");
assert.deepEqual([filaCarla[5], filaCarla[9]], ["PER", "Tenía TH34 (7:00 am – 7:00 am)"]);
assert.deepEqual(excel.find((r) => r[1] === "Beto").slice(4, 9), ["Descanso", "", "", "", ""]);

console.log("OK personal por día");
