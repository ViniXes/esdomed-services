// Prueba de los horarios privados (src/lib/accesoHorarios.ts,
// src/lib/esdomed/miHorario.ts, la API /api/esdomed/mi-horario y proximoTurno),
// con un Firestore simulado en memoria: no toca el proyecto real.
// Uso: node scripts/test-mi-horario.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function cargar(ruta, modulos) {
  const fuente = readFileSync(new URL(ruta, import.meta.url), "utf8");
  const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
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
  "@/lib/pacientes/helpers": { toDate: (v) => v },
});
const { proximoTurno } = cargar("../src/lib/esdomed/turnos-dia.ts", {
  "@/lib/esdomed/horarios": horarios,
  "@/lib/esdomed/permisos-plan": permisosPlan,
  "@/lib/esdomed/catalogo-plan": catalogoPlan,
  "@/lib/esdomed/plan": plan,
});
const acceso = cargar("../src/lib/accesoHorarios.ts", {});
const miHorario = cargar("../src/lib/esdomed/miHorario.ts", { "@/lib/esdomed/catalogo-plan": catalogoPlan });

// ── Quién ve los horarios de todos ──
assert.equal(acceso.gestionaHorarios("admin"), true);
for (const rol of ["esdomed", "asistente_esdomed", "agenda_ce", "medico", "trabajo_social", "", null, undefined]) {
  assert.equal(acceso.gestionaHorarios(rol), false, `${rol} no gestiona horarios`);
}
for (const rol of ["esdomed", "asistente_esdomed", "admin", "agenda_ce"]) assert.equal(acceso.tieneHorarioPropio(rol), true);
for (const rol of ["medico", "pantalla_ce", "enfermeria", null]) assert.equal(acceso.tieneHorarioPropio(rol), false);

// ── Recorte del plan ──
const celdas = (dias, mapa) => Array.from({ length: dias }, (_, i) => mapa[i + 1] ?? "");
const fila = (uid, codigo, nombre, mapa, extra = {}) => ({
  uid, codigoMarcacion: codigo, nombre, puesto: "Auxiliar", grupo: "Grupo 1", asignaciones: celdas(31, mapa), ...extra,
});
const DICIEMBRE = {
  periodo: "2026-12", anio: 2026, mes: 12, creadoPorNombre: "Jefatura", numeroHoras: "168",
  quitados: [{ uid: "q", nombre: "Persona Quitada" }],
  filas: [
    fila("ana", "A-001", "Ana Prueba", { 9: "TH34", 12: "TH34" }, {
      observaciones: "Nota de la jefatura", orden: 4,
      permisos: [{ dia: 12, tramiteId: "t1", horas: 4, parcial: true, codigoTurno: "TH34" }],
    }),
    fila("beto", "B-002", "Beto Ajeno", { 9: "PER", 10: "INC" }, { permisos: [{ dia: 9, tramiteId: "t2", horas: 24, parcial: false, codigoTurno: "TH34" }] }),
    fila("", "C-003", "Carla Sin Vinculo", { 10: "TH34" }),
  ],
};
const deAna = miHorario.planPropio(DICIEMBRE, { uid: "ana", codigoMarcacion: "A-001" });
assert.equal(deAna.filas.length, 1);
assert.equal(deAna.filas[0].nombre, "Ana Prueba");
assert.deepEqual(Object.keys(deAna).sort(), ["anio", "filas", "mes", "periodo"]);
assert.equal(deAna.filas[0].permisos.length, 1, "su permiso sí le llega");
assert.equal("observaciones" in deAna.filas[0], false, "las notas de la jefatura no salen");
for (const ajeno of ["Beto", "Carla", "Quitada", "Jefatura", "t2"]) {
  assert.equal(JSON.stringify(deAna).includes(ajeno), false, `no debe salir "${ajeno}"`);
}
// Código igual al de otra persona (error de digitación): manda el uid.
assert.deepEqual(miHorario.planPropio(DICIEMBRE, { uid: "dora", codigoMarcacion: "B-002" }).filas, []);
// Fila sin vincular: el código sirve de respaldo, sin importar mayúsculas ni espacios.
assert.equal(miHorario.planPropio(DICIEMBRE, { uid: "carla", codigoMarcacion: " c-003 " }).filas[0].nombre, "Carla Sin Vinculo");
// Sin código no se puede tomar una fila sin vincular.
assert.deepEqual(miHorario.planPropio(DICIEMBRE, { uid: "x" }).filas, []);
assert.deepEqual(miHorario.planPropio({ ...DICIEMBRE, filas: undefined }, { uid: "ana" }).filas, []);

// ── Parámetros ──
assert.deepEqual(miHorario.leerPeriodos("2026-12,2027-01,2026-12"), ["2026-12", "2027-01"]);
assert.deepEqual(miHorario.leerPeriodos(null), []);
for (const malo of ["2026-13", "../usuarios", "2026-1", "x"]) assert.equal(miHorario.leerPeriodos(malo), null, malo);
assert.equal(miHorario.leerPeriodos(Array.from({ length: 25 }, (_, i) => `20${50 + i}-01`).join(",")), null, "demasiados meses");
assert.deepEqual(miHorario.leerAnios("2026,2027"), [2026, 2027]);
assert.equal(miHorario.leerAnios("26"), null);

// ── Próximo turno ──
const persona = { uid: "ana", codigoMarcacion: "A-001" };
const planes = { "2026-12": deAna };
const en = (d, h) => new Date(2026, 11, d, h);
assert.equal(proximoTurno(planes, persona, en(9, 5)).fecha.getDate(), 9, "aún no entra: es el de hoy");
assert.equal(proximoTurno(planes, persona, en(9, 8)).fecha.getDate(), 12, "ya entró: el siguiente");
assert.equal(proximoTurno(planes, persona, en(12, 8)), null, "no quedan turnos en lo cargado");
assert.equal(proximoTurno({}, persona, en(9, 8)), null, "sin plan");
const ENERO = { periodo: "2027-01", anio: 2027, mes: 1, filas: [fila("ana", "A-001", "Ana Prueba", { 2: "TH34" })] };
const cruce = proximoTurno({ ...planes, "2027-01": ENERO }, persona, en(30, 8));
assert.equal(cruce.fecha.getFullYear(), 2027);
assert.equal(cruce.fecha.getDate(), 2, "cruza de año");

// ── API, con los manejadores reales ──
const base = {
  usuarios: {
    ana: { role: "esdomed", codigoMarcacion: "A-001" },
    beto: { role: "asistente_esdomed", codigoMarcacion: "B-002" },
    kathya: { role: "agenda_ce" },
    jefe: { role: "admin", codigoMarcacion: "J-009" },
    baja: { role: "esdomed", codigoMarcacion: "A-001", activo: false },
    doctor: { role: "medico" },
  },
  planes_trabajo: { "2026-12": DICIEMBRE },
  vacaciones_programadas: {
    2027: { anio: 2027, asignaciones: [
      { uid: "ana", codigoMarcacion: "A-001", nombre: "Ana Prueba", mes: 3, quincena: 1 },
      { uid: "beto", codigoMarcacion: "B-002", nombre: "Beto Ajeno", mes: 4, quincena: 1 },
    ] },
  },
};
const { GET } = cargar("../src/app/api/esdomed/mi-horario/route.ts", {
  "next/server": { NextResponse: { json: (cuerpo, init = {}) => ({ status: init.status ?? 200, headers: init.headers ?? {}, cuerpo }) } },
  "@/lib/firebase-admin": {
    adminAuth: { verifyIdToken: async (t) => { if (!t.startsWith("sesion-")) throw new Error("token"); return { uid: t.slice(7) }; } },
    adminDb: { collection: (c) => ({ doc: (id) => ({ get: async () => ({ exists: !!base[c]?.[id], data: () => base[c]?.[id] }) }) }) },
  },
  "@/lib/accesoHorarios": acceso,
  "@/lib/esdomed/miHorario": miHorario,
});
const pedir = (token, consulta) => GET({
  headers: { get: (h) => (h === "Authorization" && token ? `Bearer ${token}` : null) },
  nextUrl: { searchParams: new URLSearchParams(consulta) },
});
const TODO = "periodos=2026-12,2027-01&vacaciones=2027";

assert.equal((await pedir(null, TODO)).status, 401);
assert.equal((await pedir("falso", TODO)).status, 401);
assert.equal((await pedir("sesion-doctor", TODO)).status, 403);
assert.equal((await pedir("sesion-baja", TODO)).status, 403, "dado de baja");
assert.equal((await pedir("sesion-nadie", TODO)).status, 403);
assert.equal((await pedir("sesion-ana", "")).status, 400);
assert.equal((await pedir("sesion-ana", "periodos=todos")).status, 400);

const ana = await pedir("sesion-ana", TODO);
assert.equal(ana.status, 200);
assert.equal(ana.headers["Cache-Control"], "private, no-store");
assert.equal(ana.cuerpo.planes["2027-01"], null, "mes sin plan");
assert.equal(ana.cuerpo.vacaciones["2027"].length, 1);
assert.equal(JSON.stringify(ana.cuerpo).includes("Beto"), false);
// No hay forma de pedir el de otra persona: el uid sale de la sesión.
const truco = await pedir("sesion-ana", `${TODO}&uid=beto&codigoMarcacion=B-002`);
assert.equal(JSON.stringify(truco.cuerpo).includes("Beto"), false);

// El asistente (Denys) recibe lo mismo que cualquiera: lo suyo.
const asistente = await pedir("sesion-beto", TODO);
assert.deepEqual(asistente.cuerpo.planes["2026-12"].filas.map((f) => f.nombre), ["Beto Ajeno"]);
assert.equal(JSON.stringify(asistente.cuerpo).includes("Ana"), false);
// Quien no está en el plan recibe el mes sin filas, no un error.
assert.deepEqual((await pedir("sesion-kathya", TODO)).cuerpo.planes["2026-12"].filas, []);
// Por esta vía ni el admin recibe filas ajenas.
assert.deepEqual((await pedir("sesion-jefe", TODO)).cuerpo.planes["2026-12"].filas, []);

console.log("✔ Horarios privados: acceso, recorte del plan, próximo turno y API.");
