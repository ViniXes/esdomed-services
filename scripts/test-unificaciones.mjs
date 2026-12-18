// node scripts/test-unificaciones.mjs
// Unificación de expedientes: quién entra, validación del reporte, señales de que
// son dos personas, avisos (también encadenados), período, búsqueda, Excel y menús.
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

const acceso = transpilar("../src/lib/accesoUnificaciones.ts");
const formato = transpilar("../src/lib/sisFormato.ts");
const nombres = transpilar("../src/lib/consultaExterna/nombres.ts");
const bajas = transpilar("../src/lib/usuariosSisDeshabilitados.ts", (r) =>
  r === "@/lib/sisFormato" ? formato : transpilar("../src/lib/solicitudesUsuarioSis.ts"));
const u = transpilar("../src/lib/unificacionesExpediente.ts", (r) =>
  ({ "@/lib/sisFormato": formato, "@/lib/consultaExterna/nombres": nombres, "@/lib/usuariosSisDeshabilitados": bajas })[r]);

// ── Quién entra ──
for (const rol of ["esdomed", "asistente_esdomed", "admin", "agenda_ce"]) assert.equal(acceso.gestionaUnificaciones(rol), true, rol);
for (const rol of ["medico", "trabajo_social", "psicologia", "consulta_externa", "medico_licenciado_dimes", "pantalla_ce", undefined]) {
  assert.equal(acceso.gestionaUnificaciones(rol), false, String(rol));
}
for (const rol of ["esdomed", "asistente_esdomed", "admin", "agenda_ce", "medico_licenciado_dimes"]) assert.equal(acceso.veUnificaciones(rol), true, rol);
for (const rol of ["medico", "trabajo_social", "psicologia", "consulta_externa", "", null]) assert.equal(acceso.veUnificaciones(rol), false, String(rol));
assert.equal(acceso.gestionaUnificaciones("medico_licenciado_dimes"), false, "DIMES solo consulta");
assert.equal(acceso.anulaUnificacion("medico_licenciado_dimes", "u1", "u1"), false);
assert.equal(acceso.rutaUnificaciones("medico_licenciado_dimes"), "/dashboard/unificaciones");
for (const rol of ["medico", "trabajo_social", "psicologia", "agenda_ce", "esdomed"]) assert.equal(acceso.consultaUnificacion(rol), true, rol);
for (const rol of ["pantalla_ce", "mensajes_ce", "rrhh", "", null]) assert.equal(acceso.consultaUnificacion(rol), false, String(rol));
assert.equal(acceso.rutaUnificaciones("agenda_ce"), "/consulta-externa/unificaciones");
assert.equal(acceso.rutaUnificaciones("esdomed"), "/dashboard/unificaciones");
assert.equal(acceso.anulaUnificacion("esdomed", "u1", "u1"), true, "la suya");
assert.equal(acceso.anulaUnificacion("esdomed", "u1", "u2"), false, "la de otra persona no");
assert.equal(acceso.anulaUnificacion("agenda_ce", "", ""), false);
assert.equal(acceso.anulaUnificacion("asistente_esdomed", "u1", "u2"), true);
assert.equal(acceso.anulaUnificacion("medico", "u1", "u1"), false);

// ── Expedientes ──
const norm = (v) => u.normalizarExpediente(v, 2026);
assert.equal(norm("  12345 - 26 "), "12345-26");
assert.equal(norm("12345–26"), "12345-26", "guion largo");
assert.equal(norm("1234526"), "12345-26", "sin guion");
assert.equal(norm("15193"), "15193", "sin año no se adivina: 93 no es un año posible");
assert.equal(norm("1234527"), "1234527", "2027 todavía no existe");
assert.equal(norm("00123-26"), "123-26");
assert.equal(norm(null), "");
assert.equal(u.esExpediente("99-21"), true);
assert.equal(u.esExpediente("12345"), false);
assert.deepEqual(u.validarExpedientes("12345-26", "678-25"), { ok: true, a: "12345-26", b: "678-25" });
assert.equal(u.validarExpedientes("12345-26", "").ok, false);
assert.equal(u.validarExpedientes("12345-26", "012345 - 26").ok, false, "es el mismo");
assert.equal(u.validarExpedientes("12345", "678-25").ok, false);
// Temporales del SIS: una T y el número, sin año.
assert.equal(norm(" t 60355 "), "T60355");
assert.equal(norm("T-60355"), "T60355");
assert.equal(u.esExpedienteTemporal("T60355"), true);
assert.equal(u.esExpediente("T60355"), false, "certificaciones sigue pidiendo el año");
assert.equal(u.esExpedienteUnificable("T60355"), true);
assert.equal(u.esExpedienteUnificable("T"), false);
assert.equal(u.esExpedienteUnificable("T603-55"), false);
assert.equal(u.esExpedienteUnificable("X60355"), false);
assert.deepEqual(u.validarExpedientes("12345-26", "t60355"), { ok: true, a: "12345-26", b: "T60355" });
assert.deepEqual(u.validarExpedientes("T60355", "T-60356"), { ok: true, a: "T60355", b: "T60356" });
assert.equal(u.validarExpedientes("T60355", "t 60355").ok, false, "es el mismo temporal");
assert.match(u.validarExpedientes("12345-26", "T").error, /T60355/);

// ── Reporte completo ──
const HOY = "2026-12-17";
const bueno = { expedienteQueda: "12345-26", expedienteDescartado: "678-25", paciente: "  Pérez López,  Ana María ", fechaUnificacion: HOY, observacion: " con  espacios " };
assert.deepEqual(u.validarUnificacion(bueno, HOY), {
  ok: true,
  datos: { expedienteQueda: "12345-26", expedienteDescartado: "678-25", paciente: "Pérez López, Ana María", fechaUnificacion: HOY, observacion: "con espacios" },
});
const paso = (cambio) => u.validarUnificacion({ ...bueno, ...cambio }, HOY).paso;
assert.equal(paso({ expedienteQueda: "678-25" }), 1);
assert.equal(paso({ paciente: "Ana" }), 2, "un solo nombre no basta");
assert.equal(paso({ paciente: "Ana <b>Pérez</b>" }), 2);
assert.equal(paso({ fechaUnificacion: "2026-12-18" }), 3, "mañana no: ya se unificó");
assert.equal(paso({ fechaUnificacion: "2019-12-31" }), 3);
assert.equal(paso({ fechaUnificacion: "2026-02-30" }), 3);
assert.equal(paso({ fechaUnificacion: undefined }), 3);
assert.equal(u.validarUnificacion({}, HOY).ok, false);
assert.equal(u.validarPaciente("No Identificado 3").ok, true, "así vienen algunos del SIS");
assert.equal(u.validarPaciente("O'Connor-Ruiz, M. José").ok, true);
assert.equal(u.validarUnificacion({ ...bueno, observacion: "x".repeat(900) }, HOY).datos.observacion.length, u.OBSERVACION_MAX);

// ── ¿Es el mismo paciente? ──
assert.equal(u.nombresParecidos("Pérez López, Ana María", "ANA MARIA PEREZ LOPEZ"), true, "orden, tildes y mayúsculas no cuentan");
assert.equal(u.nombresParecidos("Pérez López, Ana María", "Peres Lopez, Ana"), true, "una letra de diferencia");
assert.equal(u.nombresParecidos("López, María", "Pérez, María"), false);
assert.equal(u.nombresParecidos("López García, Ana María", "Pérez Ruiz, Ana María"), false, "solo coincide el nombre de pila");
assert.equal(u.nombresParecidos("De la Cruz, José", "De la O, Pedro"), false, "las partículas no cuentan");
assert.equal(u.nombresParecidos("", "Pérez, Ana"), true, "sin nombre no hay con qué comparar");
const ana = { nombre: "Pérez López, Ana", dui: "01234567-8" };
assert.deepEqual(u.senalesDeOtraPersona(ana, { nombre: "Perez Lopez, Ana", dui: "" }), []);
assert.deepEqual(u.senalesDeOtraPersona(ana, { nombre: "Perez Lopez, Ana", dui: "012345678" }), [], "el mismo DUI sin guion");
assert.equal(u.senalesDeOtraPersona(ana, { nombre: "Perez Lopez, Ana", dui: "99999999-9" }).length, 1);
assert.equal(u.senalesDeOtraPersona(ana, { nombre: "Ruiz, Carlos", dui: "99999999-9" }).length, 2);
assert.deepEqual(u.senalesDeOtraPersona(ana, null), []);

// ── Avisos ──
const par = (expedienteDescartado, expedienteQueda, fechaUnificacion = HOY) => ({ expedienteDescartado, expedienteQueda, fechaUnificacion });
const cadena = [par("1-26", "2-26", "2026-12-01"), par("2-26", "3-26"), par("9-26", "3-26"), par("50-26", "60-26")];
assert.deepEqual(u.expedientesRelacionados("1-26", cadena).sort(), ["2-26", "3-26", "9-26"]);
assert.deepEqual(u.expedientesRelacionados("3-26", cadena).sort(), ["1-26", "2-26", "9-26"]);
assert.deepEqual(u.expedientesRelacionados("77-26", cadena), []);
assert.deepEqual(u.avisoDeUnificacion("1-26", cadena), { tipo: "descartado", vigente: "3-26", fechaUnificacion: "2026-12-01" }, "lleva hasta el último");
assert.deepEqual(u.avisoDeUnificacion("60-26", cadena), { tipo: "queda", descartados: ["50-26"] });
assert.equal(u.avisoDeUnificacion("77-26", cadena), null);
assert.equal(u.avisoDeUnificacion("1-26", [par("1-26", "2-26"), par("2-26", "1-26")]).tipo, "descartado", "un ciclo no deja la pantalla dando vueltas");

// ── Período ──
const sinRango = { desde: "", hasta: "" };
assert.deepEqual(u.rangoDelPeriodo("30d", HOY, sinRango), { desde: "2026-11-18", hasta: HOY });
assert.deepEqual(u.rangoDelPeriodo("30d", "2027-01-05", sinRango), { desde: "2026-12-07", hasta: "2027-01-05" });
assert.deepEqual(u.rangoDelPeriodo("anio", HOY, sinRango), { desde: "2026-01-01", hasta: HOY });
assert.deepEqual(u.rangoDelPeriodo("todas", HOY, sinRango), sinRango);
assert.deepEqual(u.rangoDelPeriodo("rango", HOY, { desde: "2026-12-01", hasta: "2026-12-10" }), { desde: "2026-12-01", hasta: "2026-12-10" });
assert.deepEqual(u.validarRango(null, null), sinRango);
assert.equal(u.validarRango("2026-12-10", "2026-12-01"), null, "al revés");
assert.equal(u.validarRango("ayer", ""), null);

// ── Listado ──
const fila = (cambio) => ({
  id: "x", expedienteQueda: "12345-26", expedienteDescartado: "678-25", paciente: "Pérez López, Ana María", fechaUnificacion: HOY, observacion: "",
  estado: "vigente", origen: "reporte", reportadoPorNombre: "Denys Álvarez", reportadoEn: "2026-12-17T20:05:00.000Z",
  anuladaPorNombre: null, anuladaEn: null, motivoAnulacion: null, puedeAnular: false, ...cambio,
});
const busca = (texto) => u.coincideUnificacion(fila(), texto);
for (const t of ["", "678", "678-25", "12345-26", "1234526", "perez ana", "alvarez"]) assert.equal(busca(t), true, t);
for (const t of ["999", "678-26", "carlos"]) assert.equal(busca(t), false, t);
assert.equal(u.coincideUnificacion(fila({ expedienteQueda: "12261-26" }), "1226"), true, "a medio escribir");
const anulada = fila({ id: "b", fechaUnificacion: "2026-12-16", estado: "anulada", origen: "fecha_generica", anuladaPorNombre: "Admin", anuladaEn: "2026-12-17T21:00:00.000Z", motivoAnulacion: "Era otro paciente" });
const mismoDiaAntes = fila({ id: "c", reportadoEn: "2026-12-17T15:00:00.000Z" });
assert.deepEqual(u.ordenarUnificaciones([anulada, mismoDiaAntes, fila()]).map((x) => x.id), ["x", "c", "b"]);
assert.deepEqual(u.contarUnificaciones([fila(), anulada]), { vigentes: 1, anuladas: 1 });
const [excel, excelAnulada] = u.filasExcelUnificaciones([fila(), anulada]);
assert.equal(excel["Expediente que queda"], "12345-26");
assert.equal(excel["Expediente descartado"], "678-25");
assert.equal(excel["Fecha de unificación"], "17/12/2026");
assert.equal(excel["Reportado por"], "Denys Álvarez");
assert.equal(excel["Reportado el"], "17/12/2026 14:05", "hora de El Salvador");
assert.equal(excel.Estado, "Vigente");
assert.equal(excelAnulada.Estado, "Anulada");
assert.equal(excelAnulada["Motivo de anulación"], "Era otro paciente");
assert.deepEqual(Object.keys(excel), Object.keys(excelAnulada), "las mismas columnas en todas las filas");

// ── Menús ──
const registro = transpilar("../src/lib/navRegistro.ts");
const ce = transpilar("../src/lib/accesoConsultaExterna.ts");
const nadie = new Proxy({}, { get: () => () => false });
const requerir = (r) => ({ "@/lib/navRegistro": registro, "@/lib/accesoUnificaciones": acceso, "@/lib/accesoConsultaExterna": ce, "lucide-react": {} })[r] ?? nadie;
const esdomed = transpilar("../src/lib/navEsdomed.ts", requerir);
const consultaExterna = transpilar("../src/lib/navConsultaExterna.ts", requerir);
const deEsdomed = (role) => esdomed.navItemsEsdomed({ uid: "u", role }, {}).filter((i) => i.href === acceso.RUTA_UNIFICACIONES);
for (const role of ["esdomed", "asistente_esdomed", "admin"]) assert.deepEqual(deEsdomed(role).map((i) => i.group), ["Pacientes"], role);
assert.deepEqual(deEsdomed("medico_licenciado_dimes").map((i) => i.group), [undefined], "DIMES la tiene suelta en su menú");
const deCE = (role) => consultaExterna.navItemsConsultaExterna({ uid: "u", role }).filter((i) => i.href === acceso.RUTA_UNIFICACIONES_CE);
assert.equal(deCE("agenda_ce").length, 1);
assert.equal(deCE("admin").length, 0, "ESDOMED la tiene en su panel, no dos veces");
const vetada = (role, ruta) => registro.rutaVetada(consultaExterna.ENTRADAS_CONSULTA_EXTERNA, { uid: "u", role }, ruta);
assert.equal(vetada("agenda_ce", "/consulta-externa/unificaciones/reportar"), false);
assert.equal(vetada("consulta_externa", "/consulta-externa/unificaciones"), true, "la cuenta de estación no entra");

console.log("OK: unificación de expedientes");
