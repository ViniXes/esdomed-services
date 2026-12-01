// Prueba del formato de Control de Licencia por tramos y en días
// (src/lib/tramites/tramosLicencia.ts y controlLicencia.ts), sin Firebase.
// Uso: node scripts/test-licencia-tramos.mjs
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

const toDate = (v) => (v instanceof Date ? v : v ? new Date(v) : undefined);
const helpers = { toDate };
const horarios = cargar("../src/lib/esdomed/horarios.ts", {});
const catalogoPlan = cargar("../src/lib/esdomed/catalogo-plan.ts", { "@/lib/esdomed/horarios": horarios });
const permisosPlan = cargar("../src/lib/esdomed/permisos-plan.ts", {
  "@/lib/firestoreMeter": {},
  "@/lib/firebase": {},
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/catalogo-plan": catalogoPlan,
  "@/lib/pacientes/helpers": helpers,
});
const tramosMod = cargar("../src/lib/tramites/tramosLicencia.ts", {
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/permisos-plan": permisosPlan,
  "@/lib/pacientes/helpers": helpers,
});
const NOMBRES_MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const licencia = cargar("../src/lib/tramites/controlLicencia.ts", {
  "@/lib/pacientes/helpers": helpers,
  "@/lib/esdomed/plan": { NOMBRES_MES },
});
const { tramosDelPermiso, periodosParaTramos } = tramosMod;

const fecha = (d, h = 0, m = 0, mes = 12) => new Date(2026, mes - 1, d, h, m);
const corta = (t) => ({
  inicio: licencia.fechaCortaLicencia(t.inicio) + " " + licencia.horaLicencia(t.inicio),
  fin: licencia.fechaCortaLicencia(t.fin) + " " + licencia.horaLicencia(t.fin),
  horas: t.horas,
  dias: t.diasCompletos,
});

// Administrativo de lunes a viernes, MA1 (6:30 am – 2:30 pm, 8 h), diciembre 2026.
const asignacionesAdmin = Array.from({ length: 31 }, (_, i) => {
  const dow = new Date(2026, 11, i + 1).getDay();
  return dow === 0 || dow === 6 ? "" : "MA1";
});
const filaAdmin = { uid: "u1", codigoMarcacion: "A-206", nombre: "X", asignaciones: asignacionesAdmin };
const permisoAdmin = { id: "t1", fechaInicio: fecha(17, 6, 30), fechaFin: fecha(23, 14, 30), horas: 40 };

// 1. Pendiente: el plan todavía tiene los turnos.
assert.deepEqual(periodosParaTramos(permisoAdmin), ["2026-12"]);
let tramos = tramosDelPermiso(permisoAdmin, { "2026-12": filaAdmin });
assert.deepEqual(tramos.map(corta), [
  { inicio: "17/12/2026 6:30 a. m.", fin: "18/12/2026 2:30 p. m.", horas: 16, dias: 2 },
  { inicio: "21/12/2026 6:30 a. m.", fin: "23/12/2026 2:30 p. m.", horas: 24, dias: 3 },
]);

// 2. Aprobado: las celdas dicen PER y el turno queda en fila.permisos.
const conPer = [...asignacionesAdmin];
const permisos = [];
for (const d of [17, 18, 21, 22, 23]) {
  conPer[d - 1] = "PER";
  permisos.push({ dia: d, tramiteId: "t1", horas: 8, parcial: false, codigoTurno: "MA1" });
}
tramos = tramosDelPermiso(permisoAdmin, { "2026-12": { ...filaAdmin, asignaciones: conPer, permisos } });
assert.deepEqual(tramos.map((t) => [t.horas, t.diasCompletos]), [[16, 2], [24, 3]]);

// 3. Controles: uno por tramo, en días y sin horas (salvo que se pidan).
const tramiteAdmin = { ...permisoAdmin, categoria: "A1_permiso_con_goce", estado: "aprobado" };
const empleado = { nombre: "Denys Álvarez", codigoMarcacion: "a-206" };
let controles = licencia.datosControlLicencia(tramiteAdmin, empleado, fecha(30, 10, 0, 11), tramos);
assert.equal(controles.length, 2);
const resumen = (c) => [c.fechaInicio, c.fechaFin, c.dias, c.horas, c.minutos, c.horaInicio, c.horaFin];
assert.deepEqual(controles.map(resumen), [
  ["17/12/2026", "18/12/2026", "2", "-", "-", "", ""],
  ["21/12/2026", "23/12/2026", "3", "-", "-", "", ""],
]);
assert.ok(controles.every((c) => c.enDias));
assert.equal(controles[0].codigo, "A-206");
assert.equal(controles[0].emision, "30 de noviembre de 2026");
controles = licencia.datosControlLicencia(tramiteAdmin, empleado, fecha(30, 10, 0, 11), tramos, { incluirHoras: true });
assert.deepEqual(controles.map(resumen), [
  ["17/12/2026", "18/12/2026", "2", "-", "-", "6:30 a. m.", "2:30 p. m."],
  ["21/12/2026", "23/12/2026", "3", "-", "-", "6:30 a. m.", "2:30 p. m."],
]);
// Sin tramos: un solo control con el rango y las horas del trámite.
controles = licencia.datosControlLicencia({ ...permisoAdmin, categoria: "A4_compensatorio", estado: "pendiente" }, { nombre: "x" }, new Date(), null);
assert.deepEqual(controles.map(resumen), [["17/12/2026", "23/12/2026", "-", "40", "-", "6:30 a. m.", "2:30 p. m."]]);
assert.equal(controles[0].enDias, false);

// 4. Días seguidos (lunes a miércoles): un solo tramo → un solo control de 3 días.
tramos = tramosDelPermiso({ id: "t2", fechaInicio: fecha(21, 6, 30), fechaFin: fecha(23, 14, 30), horas: 24 }, { "2026-12": filaAdmin });
assert.deepEqual(tramos.map(corta), [{ inicio: "21/12/2026 6:30 a. m.", fin: "23/12/2026 2:30 p. m.", horas: 24, dias: 3 }]);

// 5. Un solo turno (completo o fracción): no se lee el plan y va en horas, con
//    su hora de inicio y fin ("8 horas, de 7 a 3").
const unDia = { id: "t3", fechaInicio: fecha(17, 7), fechaFin: fecha(17, 15), horas: 8 };
assert.deepEqual(periodosParaTramos(unDia), []);
assert.equal(tramosDelPermiso(unDia, { "2026-12": filaAdmin }), null);
controles = licencia.datosControlLicencia({ ...unDia, categoria: "A1_permiso_con_goce", estado: "aprobado" }, empleado, new Date(), null);
assert.deepEqual(controles.map(resumen), [["17/12/2026", "17/12/2026", "-", "8", "-", "7:00 a. m.", "3:00 p. m."]]);
// La casilla de las horas no cambia nada en horas.
assert.deepEqual(
  licencia.datosControlLicencia({ ...unDia, categoria: "A1_permiso_con_goce", estado: "aprobado" }, empleado, new Date(), null, { incluirHoras: true }).map(resumen),
  controles.map(resumen),
);
const fraccion = { id: "t3b", fechaInicio: fecha(17, 6, 30), fechaFin: fecha(17, 10, 30), horas: 4 };
assert.equal(tramosDelPermiso(fraccion, { "2026-12": filaAdmin }), null);
controles = licencia.datosControlLicencia({ ...fraccion, categoria: "A1_permiso_con_goce", estado: "aprobado" }, empleado, new Date(), null);
assert.deepEqual(controles.map(resumen), [["17/12/2026", "17/12/2026", "-", "4", "-", "6:30 a. m.", "10:30 a. m."]]);

// 5b. Viernes 18 y lunes 21: dos controles de un día, los dos en horas.
tramos = tramosDelPermiso({ id: "t3c", fechaInicio: fecha(18, 6, 30), fechaFin: fecha(21, 14, 30), horas: 16 }, { "2026-12": filaAdmin });
assert.deepEqual(tramos.map(corta), [
  { inicio: "18/12/2026 6:30 a. m.", fin: "18/12/2026 2:30 p. m.", horas: 8, dias: null },
  { inicio: "21/12/2026 6:30 a. m.", fin: "21/12/2026 2:30 p. m.", horas: 8, dias: null },
]);
controles = licencia.datosControlLicencia({ id: "t3c", fechaInicio: fecha(18, 6, 30), fechaFin: fecha(21, 14, 30), horas: 16, categoria: "A1_permiso_con_goce", estado: "aprobado" }, empleado, new Date(), tramos);
assert.deepEqual(controles.map(resumen), [
  ["18/12/2026", "18/12/2026", "-", "8", "-", "6:30 a. m.", "2:30 p. m."],
  ["21/12/2026", "21/12/2026", "-", "8", "-", "6:30 a. m.", "2:30 p. m."],
]);

// 6. Las horas no cuadran con el plan (se pidió a mano o el plan cambió): rango tal cual.
assert.equal(tramosDelPermiso({ ...permisoAdmin, horas: 32 }, { "2026-12": filaAdmin }), null);

// 7. Sin fila en el plan del mes: rango tal cual.
assert.equal(tramosDelPermiso(permisoAdmin, {}), null);

// 8. Operativo de 24 h (TH34, 7 am – 7 am) los días 1, 4 y 7: permiso de los turnos 1 y 4.
//    El turno del 7 no entra aunque el 5 (día en que termina) esté en el rango.
const asignacionesOp = Array.from({ length: 31 }, (_, i) => ([1, 4, 5, 7].includes(i + 1) ? "TH34" : ""));
asignacionesOp[4] = ""; // el 5 descansa
const filaOp = { uid: "u2", codigoMarcacion: "B-1", nombre: "Y", asignaciones: asignacionesOp };
tramos = tramosDelPermiso({ id: "t4", fechaInicio: fecha(1, 7), fechaFin: fecha(5, 7), horas: 48 }, { "2026-12": filaOp });
assert.deepEqual(tramos.map(corta), [
  { inicio: "1/12/2026 7:00 a. m.", fin: "2/12/2026 7:00 a. m.", horas: 24, dias: null },
  { inicio: "4/12/2026 7:00 a. m.", fin: "5/12/2026 7:00 a. m.", horas: 24, dias: null },
]);
// Los turnos de 24 h siguen en horas, con su hora de inicio y fin.
controles = licencia.datosControlLicencia({ id: "t4", fechaInicio: fecha(1, 7), fechaFin: fecha(5, 7), horas: 48, categoria: "A1_permiso_con_goce", estado: "pendiente" }, empleado, new Date(), tramos);
assert.deepEqual(controles.map(resumen)[0], ["1/12/2026", "2/12/2026", "-", "24", "-", "7:00 a. m.", "7:00 a. m."]);
// Un turno de 24 h solo: es de un turno, va en horas con el rango tal cual.
assert.equal(tramosDelPermiso({ id: "t4b", fechaInicio: fecha(4, 7), fechaFin: fecha(5, 7), horas: 24 }, { "2026-12": filaOp }), null);

// 9. Cruza de mes: viernes 27/11, lunes 30/11 y martes 1/12 → tramos 27 y 30–1
//    (el 30/11 y el 1/12 son seguidos aunque estén en planes distintos).
const asignacionesNov = Array.from({ length: 30 }, (_, i) => {
  const dow = new Date(2026, 10, i + 1).getDay();
  return dow === 0 || dow === 6 ? "" : "MA1";
});
const cruce = { id: "t5", fechaInicio: fecha(27, 6, 30, 11), fechaFin: fecha(1, 14, 30), horas: 24 };
assert.deepEqual(periodosParaTramos(cruce), ["2026-11", "2026-12"]);
tramos = tramosDelPermiso(cruce, { "2026-11": { ...filaAdmin, asignaciones: asignacionesNov }, "2026-12": filaAdmin });
assert.deepEqual(tramos.map(corta), [
  { inicio: "27/11/2026 6:30 a. m.", fin: "27/11/2026 2:30 p. m.", horas: 8, dias: null },
  { inicio: "30/11/2026 6:30 a. m.", fin: "1/12/2026 2:30 p. m.", horas: 16, dias: 2 },
]);
// Sin el plan de diciembre no se parte.
assert.equal(tramosDelPermiso(cruce, { "2026-11": { ...filaAdmin, asignaciones: asignacionesNov } }), null);

// 10. Aprobado con un día en fracción: ese tramo va en horas, el otro en días.
const mixto = [17, 18, 21, 22, 23].map((d) => ({ dia: d, tramiteId: "t6", horas: d === 23 ? 4 : 8, parcial: d === 23, codigoTurno: "MA1" }));
tramos = tramosDelPermiso(
  { id: "t6", fechaInicio: fecha(17, 6, 30), fechaFin: fecha(23, 10, 30), horas: 36 },
  { "2026-12": { ...filaAdmin, asignaciones: conPer, permisos: mixto } },
);
assert.deepEqual(tramos.map((t) => [t.horas, t.diasCompletos]), [[16, 2], [20, null]]);

// 11. Solo un permiso aprobado tiene formato; el pendiente lo tendrá al aprobarse.
const conFechas = { categoria: "A1_permiso_con_goce", fechaInicio: fecha(17, 6, 30), fechaFin: fecha(17, 14, 30) };
assert.equal(licencia.admiteControlLicencia({ ...conFechas, estado: "aprobado" }), true);
for (const estado of ["pendiente", "rechazado", "anulado", "subido"]) {
  assert.equal(licencia.admiteControlLicencia({ ...conFechas, estado }), false, `${estado} no se imprime`);
}
assert.equal(licencia.esperaAprobacionParaLicencia({ ...conFechas, estado: "pendiente" }), true);
for (const estado of ["aprobado", "rechazado", "anulado"]) {
  assert.equal(licencia.esperaAprobacionParaLicencia({ ...conFechas, estado }), false);
}
// Las tres categorías con formato, y ninguna otra aunque esté aprobada.
for (const categoria of ["A1_permiso_con_goce", "A2_permiso_sin_goce", "A4_compensatorio"]) {
  assert.equal(licencia.admiteControlLicencia({ ...conFechas, categoria, estado: "aprobado" }), true);
}
assert.equal(licencia.admiteControlLicencia({ ...conFechas, categoria: "E_inconsistencia_marcacion", estado: "aprobado" }), false);
// Un compensatorio viejo, sin fechas, no tiene formato ni lo espera.
assert.equal(licencia.admiteControlLicencia({ categoria: "A4_compensatorio", estado: "aprobado" }), false);
assert.equal(licencia.esperaAprobacionParaLicencia({ categoria: "A4_compensatorio", estado: "pendiente" }), false);

console.log("OK: formato de licencia por tramos y en días");
