// node scripts/test-solicitud-usuario-sis.mjs
// Solicitud pública de usuario SIS: qué falta en cada paso, cómo se limpia lo
// que llega y la búsqueda en las listas (especialidad, servicio y jefatura).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function transpilar(ruta, requerir = () => ({})) {
  const codigo = ts.transpileModule(readFileSync(new URL(ruta, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", "require", codigo)(mod.exports, mod, requerir);
  return mod.exports;
}

const catalogo = transpilar("../src/lib/solicitudesUsuarioSis.ts");
const dui = transpilar("../src/lib/dui.ts");
const v = transpilar("../src/lib/solicitudUsuarioSisValidacion.ts", (r) => (r === "@/lib/dui" ? dui : catalogo));
const { filtrarOpciones } = transpilar("../src/lib/consultaExterna/citasProgramadas.ts");
const { SERVICIOS_HOSPITALARIOS } = transpilar("../src/lib/servicios.ts");

const COMPLETA = {
  nombre: "  ana   MARIA de la cruz ", tipoDocumento: "dui", numeroDocumento: "012345678", correo: " Ana@Correo.COM ", telefono: "7777-8888",
  cargo: "medico_licenciado", numeroJunta: " 19711a ", esResidente: "no", yaTuvoUsuario: "si",
  servicio: "Consulta Externa", servicioNoListado: false,
  especialidad: "Otras Atenciones Consulta Externa Médica-Consulta Externa-MINSAL", autorizadoPor: "Laura Estela Miranda Iraheta",
};

// ── Lectura ──
const leida = v.leerSolicitudSis(COMPLETA);
assert.equal(leida.nombre, "Ana Maria de la Cruz");
assert.equal(leida.numeroDocumento, "01234567-8");
assert.equal(leida.correo, "ana@correo.com");
assert.equal(leida.telefono, "77778888");
assert.equal(leida.numeroJunta, "19711A");
assert.equal(v.faltaEnSolicitud(leida), null);
assert.deepEqual(v.leerSolicitudSis(leida), leida, "leer dos veces no cambia nada");
// Como lo enviaba la primera versión del formulario: solo `dui`, sin tipo.
assert.equal(v.leerSolicitudSis({ dui: "012345678" }).tipoDocumento, "dui");
assert.equal(v.leerSolicitudSis({ dui: "012345678" }).numeroDocumento, "01234567-8");
assert.equal(v.leerSolicitudSis({ tipoDocumento: "pasaporte", numeroDocumento: "a1234567" }).numeroDocumento, "A1234567");
assert.equal(v.leerSolicitudSis({ ...COMPLETA, cargo: "medico_interno" }).especialidad, "", "el médico interno no lleva especialidad");
assert.equal(v.leerSolicitudSis({ esResidente: "quizá" }).esResidente, "");

// ── Qué falta ──
const falta = (cambios) => v.faltaEnSolicitud(v.leerSolicitudSis({ ...COMPLETA, ...cambios }));
const en = (cambios) => { const f = falta(cambios); return f && `${f.paso}:${f.campo}`; };
assert.equal(en({ nombre: "Ana" }), "1:nombre");
assert.equal(en({ tipoDocumento: "" }), "1:tipoDocumento");
assert.equal(en({ numeroDocumento: "0123" }), "1:numeroDocumento");
assert.equal(en({ tipoDocumento: "pasaporte", numeroDocumento: "" }), "1:numeroDocumento");
assert.equal(en({ tipoDocumento: "pasaporte", numeroDocumento: "A1234567" }), null);
assert.equal(en({ correo: "ana@correo" }), "1:correo");
assert.equal(en({ telefono: "7777888" }), "1:telefono");
assert.equal(en({ cargo: "jefe" }), "2:cargo");
assert.equal(en({ esResidente: "" }), "2:esResidente");
assert.equal(en({ yaTuvoUsuario: "" }), "2:yaTuvoUsuario");
assert.equal(en({ numeroJunta: "" }), null, "la junta es opcional");
assert.equal(en({ servicio: "" }), "3:servicio");
assert.equal(en({ servicio: "", servicioNoListado: true }), null);
assert.equal(en({ especialidad: "" }), null, "la especialidad es opcional");
assert.equal(en({ especialidad: "Cardiología" }), "3:especialidad");
assert.equal(en({ autorizadoPor: "Otra Persona" }), "3:autorizadoPor");
assert.equal(en({ nombre: "", autorizadoPor: "" }), "1:nombre", "se corrige desde el primer paso");
assert.equal(v.faltaEnPaso(v.SOLICITUD_SIS_VACIA, 4), null, "el paso de confirmar no pide datos");
for (const paso of [1, 2, 3]) assert.equal(v.faltaEnPaso(v.SOLICITUD_SIS_VACIA, paso).paso, paso);

// ── Búsqueda en las listas ──
const buscar = (opciones, texto) => filtrarOpciones(opciones, texto).map((o) => o.etiqueta);
const especialidades = catalogo.ESPECIALIDADES_SIS.map((e) => ({ etiqueta: e, buscar: v.palabrasDeEspecialidad(e) }));
assert.equal(buscar(especialidades, "cardiologia")[0], "Cardiología-Hospitalización-MINSAL");
assert.deepEqual(buscar(especialidades, "medicina interna emergencia"), ["Medicina Interna-Emergencia-MINSAL"]);
assert.deepEqual(buscar(especialidades, "urologia"), ["Urología-BM-Hospitalización-MINSAL", "Neurología-Hospitalización-MINSAL", "Neurología-BM-Hospitalización-MINSAL"]);
assert.ok(buscar(especialidades, "bienestar magisterial").every((e) => e.includes("-BM-")));
assert.equal(buscar(especialidades, "bienestar magisterial").length, catalogo.ESPECIALIDADES_SIS.filter((e) => e.includes("-BM-")).length);
assert.equal(buscar(especialidades, "").length, catalogo.ESPECIALIDADES_SIS.length);

const servicios = SERVICIOS_HOSPITALARIOS.map((s) => ({ etiqueta: s, buscar: v.palabrasDeServicio(s) }));
assert.match(buscar(servicios, "uci")[0], /intensivos/i, "UCI encuentra primero los intensivos");
assert.ok(buscar(servicios, "ucin").every((s) => /intermedios/i.test(s)));
assert.ok(buscar(servicios, "ucin").length > 0);
assert.deepEqual(buscar(servicios, "hombres 2"), ["Medicina Interna Hombres 2"]);

const jefaturas = catalogo.JEFATURAS_SIS.map((j) => ({ etiqueta: j.nombre, detalle: j.cargo, buscar: j.cargo }));
assert.deepEqual(buscar(jefaturas, "directora"), ["Laura Estela Miranda Iraheta"]);
assert.deepEqual(buscar(jefaturas, "consulta externa"), ["Brenda Abigail Benítez Benítez"]);
assert.equal(buscar(jefaturas, "enfermeria")[0], "Josue Mauricio Delgado Ramirez");
assert.deepEqual(buscar(jefaturas, "benitez"), ["Brenda Abigail Benítez Benítez"]);

console.log("OK: solicitud de usuario SIS (pasos, lectura y búsqueda en las listas)");
