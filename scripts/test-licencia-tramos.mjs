// Prueba del formato de Control de Licencia partido por tramos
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
const permisosPlan = cargar("../src/lib/esdomed/permisos-plan.ts", {
  "@/lib/firestoreMeter": {},
  "@/lib/firebase": {},
  "@/lib/esdomed/horarios": horarios,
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
  { inicio: "17/12/2026 6:30 a. m.", fin: "18/12/2026 2:30 p. m.", horas: 16 },
  { inicio: "21/12/2026 6:30 a. m.", fin: "23/12/2026 2:30 p. m.", horas: 24 },
]);

// 2. Aprobado: las celdas dicen PER y el turno queda en fila.permisos.
const conPer = [...asignacionesAdmin];
const permisos = [];
for (const d of [17, 18, 21, 22, 23]) {
  conPer[d - 1] = "PER";
  permisos.push({ dia: d, tramiteId: "t1", horas: 8, parcial: false, codigoTurno: "MA1" });
}
tramos = tramosDelPermiso(permisoAdmin, { "2026-12": { ...filaAdmin, asignaciones: conPer, permisos } });
assert.deepEqual(tramos.map((t) => t.horas), [16, 24]);

// 3. Controles: uno por tramo, con sus horas.
const controles = licencia.datosControlLicencia(
  { ...permisoAdmin, categoria: "A1_permiso_con_goce", estado: "aprobado" },
  { nombre: "Denys Álvarez", codigoMarcacion: "a-206" },
  fecha(30, 10, 0, 11),
  tramos,
);
assert.equal(controles.length, 2);
assert.deepEqual(controles.map((c) => [c.fechaInicio, c.fechaFin, c.horas, c.horaInicio, c.horaFin]), [
  ["17/12/2026", "18/12/2026", "16", "6:30 a. m.", "2:30 p. m."],
  ["21/12/2026", "23/12/2026", "24", "6:30 a. m.", "2:30 p. m."],
]);
assert.equal(controles[0].codigo, "A-206");
assert.equal(controles[0].emision, "30 de noviembre de 2026");
// Sin tramos: un solo control con el rango y las horas del trámite.
assert.equal(licencia.datosControlLicencia({ ...permisoAdmin, categoria: "A4_compensatorio", estado: "pendiente" }, { nombre: "x" }, new Date(), null).length, 1);

// 4. Días seguidos (lunes a miércoles): un solo tramo → un solo control.
assert.equal(tramosDelPermiso({ id: "t2", fechaInicio: fecha(21, 6, 30), fechaFin: fecha(23, 14, 30), horas: 24 }, { "2026-12": filaAdmin }), null);

// 5. Un solo turno: no se lee el plan.
const unTurno = { id: "t3", fechaInicio: fecha(17, 6, 30), fechaFin: fecha(17, 10, 30), horas: 4 };
assert.deepEqual(periodosParaTramos(unTurno), []);
assert.equal(tramosDelPermiso(unTurno, {}), null);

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
  { inicio: "1/12/2026 7:00 a. m.", fin: "2/12/2026 7:00 a. m.", horas: 24 },
  { inicio: "4/12/2026 7:00 a. m.", fin: "5/12/2026 7:00 a. m.", horas: 24 },
]);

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
  { inicio: "27/11/2026 6:30 a. m.", fin: "27/11/2026 2:30 p. m.", horas: 8 },
  { inicio: "30/11/2026 6:30 a. m.", fin: "1/12/2026 2:30 p. m.", horas: 16 },
]);
// Sin el plan de diciembre no se parte.
assert.equal(tramosDelPermiso(cruce, { "2026-11": { ...filaAdmin, asignaciones: asignacionesNov } }), null);

console.log("OK: formato de licencia por tramos");
