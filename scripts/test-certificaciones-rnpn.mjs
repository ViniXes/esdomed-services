// node scripts/test-certificaciones-rnpn.mjs
// Certificaciones del RNPN: quién hace qué, validación de la entrega, dónde queda,
// contador del menú, búsqueda, Excel y menús.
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

const acceso = transpilar("../src/lib/accesoCertificacionesRnpn.ts");
const formato = transpilar("../src/lib/sisFormato.ts");
const bajas = transpilar("../src/lib/usuariosSisDeshabilitados.ts", (r) =>
  r === "@/lib/sisFormato" ? formato : transpilar("../src/lib/solicitudesUsuarioSis.ts"));
const unificaciones = transpilar("../src/lib/unificacionesExpediente.ts", (r) => ({
  "@/lib/sisFormato": formato, "@/lib/consultaExterna/nombres": transpilar("../src/lib/consultaExterna/nombres.ts"), "@/lib/usuariosSisDeshabilitados": bajas,
})[r]);
const c = transpilar("../src/lib/certificacionesRnpn.ts", (r) => ({
  "@/lib/fallecidos": transpilar("../src/lib/fallecidos.ts"), "@/lib/sisFormato": formato,
  "@/lib/unificacionesExpediente": unificaciones, "@/lib/usuariosSisDeshabilitados": bajas,
})[r]);

// ── Quién hace qué ──
const RECIBEN = ["esdomed", "asistente_esdomed", "admin"];
for (const rol of RECIBEN) {
  assert.equal(acceso.recibeCertificaciones(rol), true, rol);
  assert.equal(acceso.entregaCertificaciones(rol), false, `${rol} no reporta entregas`);
}
assert.equal(acceso.entregaCertificaciones("trabajo_social"), true);
assert.equal(acceso.recibeCertificaciones("trabajo_social"), false, "Trabajo Social no confirma");
for (const rol of ["trabajo_social_ce", "medico", "psicologia", "agenda_ce", "medico_licenciado_dimes", "", null, undefined]) {
  assert.equal(acceso.veCertificaciones(rol), false, String(rol));
}
const puede = (rol, estado) => ["recibir", "no_recibida", "corregir", "anular", "comentar"].filter((a) => acceso.puedeCertificacion(a, rol, estado));
assert.deepEqual(puede("trabajo_social", "entregada"), ["corregir", "anular"]);
assert.deepEqual(puede("trabajo_social", "no_recibida"), ["corregir", "anular"]);
assert.deepEqual(puede("trabajo_social", "archivada"), [], "una archivada ya no la toca");
assert.deepEqual(puede("esdomed", "entregada"), ["recibir", "no_recibida"]);
assert.deepEqual(puede("esdomed", "no_recibida"), [], "espera a Trabajo Social");
assert.deepEqual(puede("esdomed", "archivada"), ["comentar"], "la bitácora se abre al archivar");
assert.deepEqual(puede("asistente_esdomed", "archivada"), ["anular", "comentar"]);
assert.deepEqual(puede("admin", "entregada"), ["recibir", "no_recibida", "anular"]);
for (const rol of [...RECIBEN, "trabajo_social"]) assert.deepEqual(puede(rol, "anulada"), [], `anulada: ${rol}`);
assert.deepEqual(puede("medico", "entregada"), []);

// ── Catálogo ──
assert.equal(new Set(c.TIPOS_CERTIFICACION.map((t) => t.id)).size, c.TIPOS_CERTIFICACION.length, "ids únicos");
assert.equal(c.TIPOS_CERTIFICACION.every((t) => c.GRUPOS_CERTIFICACION.includes(t.grupo)), true, "todos salen en el asistente");
assert.equal(c.nombreCertificacion({ tipo: "registro_dui", tipoDetalle: "" }), "Registro de DUI");
assert.equal(c.nombreCertificacion({ tipo: "otra", tipoDetalle: "Trámite para el exterior" }), "Trámite para el exterior");
assert.equal(c.nombreCertificacion({ tipo: "ya_no_existe", tipoDetalle: "" }), "ya_no_existe");

// ── Entrega ──
const HOY = "2026-12-20";
const una = { expediente: "1234526", paciente: "  Prueba López,  Ana ", tipo: "partida_nacimiento", tipoDetalle: "sobra", numero: " 0123 ", observacion: " con  espacios " };
const limpia = { expediente: "12345-26", paciente: "Prueba López, Ana", tipo: "partida_nacimiento", tipoDetalle: "", numero: "0123", observacion: "con espacios" };
assert.deepEqual(c.validarEntrega({ fechaEntrega: HOY, certificaciones: [una] }, HOY), { ok: true, fechaEntrega: HOY, certificaciones: [limpia] });
const falla = (certificaciones, fechaEntrega = HOY) => {
  const r = c.validarEntrega({ fechaEntrega, certificaciones }, HOY);
  assert.equal(r.ok, false);
  return [r.paso, r.indice];
};
assert.deepEqual(falla([]), [1, 0]);
assert.deepEqual(falla("x"), [1, 0]);
assert.deepEqual(falla([null]), [1, 0]);
assert.deepEqual(falla([una, { ...una, expediente: "12345" }]), [1, 1], "dice cuál de las certificaciones");
assert.deepEqual(falla([una, { ...una, numero: "9", paciente: "" }]), [1, 1]);
assert.deepEqual(falla([{ ...una, tipo: "partida" }]), [2, 0]);
assert.deepEqual(falla([{ ...una, tipo: "otra", tipoDetalle: " " }]), [2, 0]);
assert.deepEqual(falla([una, { ...una, numero: "0123" }]), [4, 1], "repetida en la misma entrega");
assert.equal(c.validarEntrega({ fechaEntrega: HOY, certificaciones: [una, { ...una, numero: "0124" }] }, HOY).ok, true, "otra igual con otro número sí");
assert.deepEqual(falla(Array.from({ length: c.MAX_POR_ENTREGA + 1 }, (_, i) => ({ ...una, numero: String(i) }))), [4, 0]);
assert.deepEqual(falla([una], "2026-12-21"), [3, 0], "futura");
assert.deepEqual(falla([una], "2019-12-31"), [3, 0], "año mal elegido");
for (const dia of ["2026-12-19", "2026-12-16", "2026-03-02", "2025-11-30"]) assert.equal(c.validarEntrega({ fechaEntrega: dia, certificaciones: [una] }, HOY).ok, true, `${dia}: cualquier día pasado`);
assert.deepEqual(falla([una], "2026-02-30"), [3, 0]);
assert.deepEqual(falla([una], ""), [3, 0]);
assert.equal(c.validarFechaEntrega("2026-12-17", HOY).ok, true);

// ── Bitácora ──
assert.deepEqual(c.validarComentario("  Se  revisó \r\n\n\n\n con la  jefatura \n"), { ok: true, texto: "Se revisó\n\ncon la jefatura" }, "conserva los renglones");
assert.equal(c.validarComentario(" \n ").ok, false);
assert.equal(c.validarComentario(undefined).ok, false); assert.equal(c.validarComentario({ a: 1 }).ok, false);
assert.equal(c.validarComentario("a".repeat(c.COMENTARIO_MAX)).ok, true);
assert.equal(c.validarComentario("a".repeat(c.COMENTARIO_MAX + 1)).ok, false, "avisa en vez de cortar lo escrito");

// ── Dónde queda ──
assert.equal(c.carpetaCertificacion("2027-01-04"), "HNES-RNPN-2027");
assert.equal(c.textoUbicacion(c.ubicacionCertificacion("2026-12-17")), "Archivero H, gaveta 4, carpeta HNES-RNPN-2026");
assert.equal(c.conservarHasta("2026-12-17"), "2036-12-17");
assert.equal(c.conservarHasta("2028-02-29"), "2038-03-01");
assert.equal(c.conservarHasta(""), "");
assert.equal(c.diasEntre("2026-12-30", "2027-01-02"), 3);
const espera = (x) => c.diasSinConfirmar({ estado: "entregada", fechaEntrega: "2026-11-01", entregadaEn: "2026-12-18T03:00:00Z", ...x }, HOY);
assert.equal(espera({}), 3, "desde que se reportó (el 17 en El Salvador), no desde la entrega");
assert.equal(espera({ estado: "archivada" }), 0);
assert.equal(espera({ entregadaEn: null, fechaEntrega: "2026-12-16" }), 4);

// ── Contador ──
assert.deepEqual(c.conteoCertificaciones(undefined), { porConfirmar: 0, noRecibidas: 0 });
assert.deepEqual(c.conteoCertificaciones({ porConfirmar: 3, noRecibidas: -1, llegoEn: "x" }), { porConfirmar: 3, noRecibidas: 0 });
assert.deepEqual(c.contarPendientes([{ estado: "entregada" }, { estado: "no_recibida" }, { estado: "entregada" }, { estado: "archivada" }]), { porConfirmar: 2, noRecibidas: 1 });

// ── Registro ──
const archivada = {
  ...limpia, id: "a", fechaEntrega: "2026-12-17", estado: "archivada", entregadaPorNombre: "Social de Prueba", entregadaEn: "2026-12-17T16:00:00Z",
  recibidaPorNombre: "Operativo de Prueba", recibidaEn: "2026-12-17T20:05:00Z", ubicacion: c.ubicacionCertificacion("2026-12-17"), motivo: "", fallecido: true, historial: [], comentarios: [],
};
for (const t of ["12345", "1234526", "0123", "lopez ana", "nacimiento", "operativo", "rnpn-2026", ""]) assert.equal(c.coincideCertificacion(archivada, t), true, t);
for (const t of ["99999", "matrimonio", "lopez pedro"]) assert.equal(c.coincideCertificacion(archivada, t), false, t);
const orden = [["1", "2026-12-17", "T1"], ["2", "2026-12-18", "T1"], ["3", "2026-12-17", "T2"]].map(([id, fechaEntrega, entregadaEn]) => ({ id, fechaEntrega, entregadaEn }));
assert.deepEqual(c.ordenarCertificaciones(orden).map((x) => x.id), ["2", "3", "1"]);
const [fila] = c.filasExcelCertificaciones([archivada]);
assert.deepEqual([fila.Certificación, fila.Estado, fila["Recibida el"], fila.Carpeta, fila["Conservar hasta"], fila.Fallecido],
  ["Partida de nacimiento", "Archivada", "17/12/2026 14:05", "HNES-RNPN-2026", "17/12/2036", "Sí"]);
const [pendiente] = c.filasExcelCertificaciones([{ ...archivada, estado: "entregada", ubicacion: null, recibidaPorNombre: "", recibidaEn: null, fallecido: false }]);
assert.deepEqual([pendiente.Archivero, pendiente.Gaveta, pendiente["Recibida el"], pendiente["Conservar hasta"]], ["", "", "", ""]);

// ── Menús ──
const registro = transpilar("../src/lib/navRegistro.ts");
const nadie = new Proxy({}, { get: () => () => false });
const deMenu = (r) => ({ "@/lib/navRegistro": registro, "@/lib/accesoCertificacionesRnpn": acceso, "lucide-react": {}, "@/lib/navComiteLesiones": { SECCION_LESIONES: { titulo: "L", entradas: [] } } })[r] ?? nadie;
const esdomed = transpilar("../src/lib/navEsdomed.ts", deMenu);
const social = transpilar("../src/lib/navTrabajoSocial.ts", deMenu);
const globos = { certificacionesRnpn: 2 };
const entrada = (menu) => menu.filter((i) => i.href === acceso.RUTA_CERTIFICACIONES).map((i) => [i.label, i.group, i.badge]);
for (const role of RECIBEN) assert.deepEqual(entrada(esdomed.navItemsEsdomed({ uid: "u", role }, globos)), [["Certificaciones RNPN", "Solicitudes y avisos", 2]], role);
assert.deepEqual(entrada(social.navItemsTrabajoSocial({ uid: "u", role: "trabajo_social" }, globos)), [["Certificaciones RNPN", "Gestiones", 2]]);
assert.equal(esdomed.rutaPermitidaDimes(acceso.RUTA_CERTIFICACIONES), false, "DIMES no entra");

console.log("OK: certificaciones del RNPN");
