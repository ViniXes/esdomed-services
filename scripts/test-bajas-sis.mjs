// node scripts/test-bajas-sis.mjs
// Lo del SIS: quién entra, usuarios deshabilitados (validación del reporte,
// anulación, búsqueda, orden y Excel), la bandeja de solicitudes (búsqueda,
// conteos y Excel) y el menú: el grupo SIS y las rutas que abre DIMES.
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

const acceso = transpilar("../src/lib/accesoSis.ts");
const catalogo = transpilar("../src/lib/solicitudesUsuarioSis.ts");
const f = transpilar("../src/lib/sisFormato.ts");
const enlazar = (r) => (r === "@/lib/solicitudesUsuarioSis" ? catalogo : r === "@/lib/sisFormato" ? f : {});
const b = transpilar("../src/lib/usuariosSisDeshabilitados.ts", enlazar);

// ── Quién entra ──
assert.equal(acceso.gestionaSis("admin"), true);
assert.equal(acceso.gestionaSis("asistente_esdomed"), true);
assert.equal(acceso.gestionaSis("medico_licenciado_dimes"), false, "DIMES no reporta ni anula");
assert.equal(acceso.gestionaSis("esdomed"), false);
assert.equal(acceso.consultaSis("medico_licenciado_dimes"), true, "DIMES consulta");
assert.equal(acceso.consultaSis("admin"), true);
assert.equal(acceso.consultaSis("medico"), false);
assert.equal(acceso.consultaSis(undefined), false);
assert.equal(acceso.esDimes("medico_licenciado_dimes"), true);
assert.equal(acceso.esDimes("admin"), false);

// ── Fechas ──
const HOY = "2026-12-03";
// 05:30 UTC del 4 de diciembre todavía es 3 de diciembre en El Salvador (UTC-6).
assert.equal(f.hoyElSalvador(new Date("2026-12-04T05:30:00Z")), "2026-12-03");
assert.equal(f.hoyElSalvador(new Date("2026-12-04T06:00:00Z")), "2026-12-04");
assert.equal(b.diaAnterior("2026-12-01"), "2026-11-30");
assert.equal(b.diaAnterior("2027-01-01"), "2026-12-31");
assert.equal(b.fechaBajaTexto("2026-11-28"), "28 nov 2026");
assert.equal(b.fechaBajaTexto("2026-01-05"), "5 ene 2026");
assert.equal(b.fechaBajaTexto(""), "—");
assert.equal(b.fechaBajaNumerica("2026-11-28"), "28/11/2026");
assert.equal(f.fechaHoraRegistro("2026-12-03T20:05:00.000Z"), "03/12/2026 14:05", "en hora de El Salvador");
assert.equal(f.fechaHoraRegistro("2026-12-04T03:59:00.000Z"), "03/12/2026 21:59", "la noche no salta de día");
assert.equal(f.fechaHoraRegistro(null), "—");

// ── Nombre ──
const nombre = (v) => b.validarNombreBaja(v);
assert.deepEqual(nombre("  JUAN  antonio PÉREZ de la O "), { ok: true, nombre: "Juan Antonio Pérez de la O" });
assert.equal(nombre("María José O'Connor-López").nombre, "María José O'Connor-López");
assert.equal(nombre("Ma. Elena Ruiz").ok, true, "la abreviatura con punto vale");
assert.equal(nombre("").ok, false);
assert.equal(nombre("Juan").ok, false, "un solo nombre no es el nombre completo");
assert.equal(nombre("A B").ok, false, "iniciales sueltas no bastan");
assert.equal(nombre("Juan Pérez 2").ok, false, "sin números");
assert.equal(nombre("Juan <b>Pérez</b>").ok, false, "sin símbolos");
assert.equal(nombre("Ana María ".repeat(40)).nombre.length <= b.NOMBRE_BAJA_MAX, true, "se recorta al máximo");

// ── Tipo de usuario: el mismo catálogo de la solicitud de usuario SIS ──
assert.equal(b.TIPOS_USUARIO_SIS.length, catalogo.CARGOS_USUARIO_SIS.length);
assert.deepEqual(b.validarTipoBaja("enfermera"), { ok: true, tipoUsuario: "enfermera", tipoUsuarioEtiqueta: "Enfermera" });
assert.equal(b.validarTipoBaja("jefe").ok, false);
assert.equal(b.validarTipoBaja("").ok, false);
assert.equal(b.etiquetaTipoUsuario("medico_interno"), "Médico Interno");
assert.equal(b.etiquetaTipoUsuario("tipo_retirado", "Tipo Retirado"), "Tipo Retirado", "si el catálogo cambia, vale lo guardado");
assert.equal(b.etiquetaTipoUsuario("tipo_retirado"), "tipo_retirado");

// ── Fecha de baja del SIS: lo que ya se hizo, nunca futura ──
const fecha = (v) => b.validarFechaBaja(v, HOY);
assert.deepEqual(fecha("2026-12-03"), { ok: true, fechaBaja: "2026-12-03" }, "hoy vale");
assert.equal(fecha("2026-11-15").ok, true);
assert.equal(fecha("2026-12-04").ok, false, "mañana no: la baja ya ocurrió");
assert.equal(fecha("2019-12-31").ok, false, "antes de 2020 es un error de dedo");
assert.equal(fecha("2026-02-30").ok, false, "un día que no existe");
assert.equal(fecha("03/12/2026").ok, false);
assert.equal(fecha("").ok, false);

// ── Fecha de baja según RRHH: RRHH puede avisarla por adelantado ──
const rrhh = (v) => b.validarFechaBajaRrhh(v, HOY);
assert.equal(b.fechaMaximaBajaRrhh("2026-12-03"), "2027-12-03");
assert.equal(b.fechaMaximaBajaRrhh("2028-02-29"), "2029-03-01", "un 29 de febrero no rompe el año siguiente");
assert.deepEqual(rrhh("2026-11-30"), { ok: true, fechaBajaRrhh: "2026-11-30" });
assert.equal(rrhh("2026-12-03").ok, true, "hoy vale");
assert.equal(rrhh("2026-12-31").ok, true, "una baja ya avisada para fin de mes");
assert.equal(rrhh("2027-12-03").ok, true, "hasta un año adelante");
assert.equal(rrhh("2027-12-04").ok, false, "más de un año adelante es el año mal elegido");
assert.equal(rrhh("2019-12-31").ok, false, "antes de 2020 es un error de dedo");
assert.equal(rrhh("2026-02-30").ok, false, "un día que no existe");
assert.equal(rrhh("").ok, false, "es obligatoria");
assert.match(rrhh("").error, /RRHH/, "el aviso dice de cuál fecha habla");
assert.match(fecha("").error, /SIS/);

// ── La baja completa: dice qué falta y en qué paso ──
const completa = { nombre: "ana maría lópez", tipoUsuario: "enfermera", fechaBajaRrhh: "2026-11-30", fechaBaja: "2026-12-01" };
assert.deepEqual(b.validarBaja(completa, HOY), {
  ok: true,
  datos: {
    nombre: "Ana María López", tipoUsuario: "enfermera", tipoUsuarioEtiqueta: "Enfermera",
    fechaBajaRrhh: "2026-11-30", fechaBaja: "2026-12-01",
  },
});
assert.equal(b.validarBaja({ ...completa, nombre: "Ana" }, HOY).paso, 1);
assert.equal(b.validarBaja({ ...completa, tipoUsuario: "" }, HOY).paso, 2);
assert.equal(b.validarBaja({ ...completa, fechaBaja: "2027-01-01" }, HOY).paso, 3);
assert.equal(b.validarBaja({}, HOY).paso, 1, "lo primero que falta es el nombre");
// Las dos fechas van en el paso 3 y se piden en orden: primero la de RRHH.
const sinRrhh = b.validarBaja({ ...completa, fechaBajaRrhh: "" }, HOY);
assert.equal(sinRrhh.paso, 3);
assert.match(sinRrhh.error, /RRHH/);
assert.match(b.validarBaja({ ...completa, fechaBajaRrhh: "", fechaBaja: "" }, HOY).error, /RRHH/, "falta primero la de RRHH");
assert.match(b.validarBaja({ ...completa, fechaBaja: "" }, HOY).error, /SIS/);
// No se exige un orden entre las dos: el SIS se puede cerrar antes o después de la baja de RRHH.
assert.equal(b.validarBaja({ ...completa, fechaBajaRrhh: "2026-12-31", fechaBaja: "2026-12-01" }, HOY).ok, true);
assert.equal(b.validarBaja({ ...completa, fechaBajaRrhh: "2026-10-31", fechaBaja: "2026-12-01" }, HOY).ok, true);
// Campos de más (quién reporta, estado) no pasan: los pone el servidor.
assert.deepEqual(
  Object.keys(b.validarBaja({ ...completa, reportadoPorNombre: "Otro", estado: "anulada" }, HOY).datos).sort(),
  ["fechaBaja", "fechaBajaRrhh", "nombre", "tipoUsuario", "tipoUsuarioEtiqueta"],
);

// ── Motivo de anulación ──
assert.equal(b.validarMotivoAnulacion("").ok, false);
assert.equal(b.validarMotivoAnulacion("   error   ").ok, false, "muy corto");
assert.deepEqual(b.validarMotivoAnulacion("  Se reportó   a la persona equivocada "), { ok: true, motivo: "Se reportó a la persona equivocada" });
assert.equal(b.validarMotivoAnulacion("m".repeat(900)).motivo.length, b.MOTIVO_ANULACION_MAX);

// ── Lista ──
const baja = (x) => ({
  id: "x", nombre: "Ana María López", tipoUsuario: "enfermera", tipoUsuarioEtiqueta: "Enfermera",
  fechaBajaRrhh: "2026-11-30", fechaBaja: "2026-12-01",
  estado: "vigente", reportadoPorNombre: "Denys Álvarez", reportadoEn: "2026-12-01T15:00:00.000Z",
  anuladaPorNombre: null, anuladaEn: null, motivoAnulacion: null, ...x,
});
const lista = [
  baja({ id: "a" }),
  baja({ id: "b", nombre: "José Peña", tipoUsuario: "medico_interno", tipoUsuarioEtiqueta: "Médico Interno", fechaBaja: "2026-12-02", reportadoPorNombre: "Admin Uno" }),
  baja({ id: "c", nombre: "Carlos Ruiz", fechaBaja: "2026-12-02", reportadoPorNombre: "Admin Dos", reportadoEn: "2026-12-02T20:00:00.000Z", estado: "anulada", anuladaPorNombre: "Admin Uno", anuladaEn: "2026-12-03T14:00:00.000Z", motivoAnulacion: "Era otra persona" }),
  baja({ id: "d", nombre: "Zoila Núñez", fechaBaja: "2026-10-15", reportadoEn: null }),
];

// La misma baja: misma persona (sin tildes ni mayúsculas) y mismo día.
assert.equal(b.esMismaBaja({ nombre: "ANA MARIA LOPEZ", fechaBaja: "2026-12-01" }, lista[0]), true);
assert.equal(b.esMismaBaja({ nombre: "Ana María López", fechaBaja: "2026-12-02" }, lista[0]), false, "otro día es otra baja");
assert.equal(b.esMismaBaja({ nombre: "Ana López", fechaBaja: "2026-12-01" }, lista[0]), false);
assert.equal(f.claveTexto("  Peña-Núñez, JOSÉ  "), "pena nunez jose");

// Buscar: cada palabra, en cualquier orden, sin tildes; también por tipo y por quien reportó.
assert.equal(b.coincideBaja(lista[0], "lopez ana"), true);
assert.equal(b.coincideBaja(lista[0], "enfermera"), true);
assert.equal(b.coincideBaja(lista[0], "denys"), true);
assert.equal(b.coincideBaja(lista[0], "lopez pedro"), false);
assert.equal(b.coincideBaja(lista[0], "   "), true, "sin texto pasan todas");

assert.deepEqual(b.filtrarBajas(lista, { texto: "", tipo: "" }).map((x) => x.id), ["a", "b", "c", "d"]);
assert.deepEqual(b.filtrarBajas(lista, { texto: "", tipo: "medico_interno" }).map((x) => x.id), ["b"]);
assert.deepEqual(b.filtrarBajas(lista, { texto: "admin", tipo: "" }).map((x) => x.id), ["b", "c"], "las anuladas siguen en la tabla");
assert.deepEqual(b.filtrarBajas(lista, { texto: "ruiz", tipo: "medico_interno" }).map((x) => x.id), []);

// Orden: la baja más reciente primero; el mismo día, la reportada al último.
assert.deepEqual(b.ordenarBajas(lista).map((x) => x.id), ["c", "b", "a", "d"]);
assert.deepEqual(lista.map((x) => x.id), ["a", "b", "c", "d"], "no cambia la lista original");

assert.deepEqual(b.tiposPresentes(lista), [
  { value: "enfermera", label: "Enfermera" },
  { value: "medico_interno", label: "Médico Interno" },
]);
assert.deepEqual(b.contarBajas(lista), { vigentes: 3, anuladas: 1 });
assert.deepEqual(b.contarBajas([]), { vigentes: 0, anuladas: 0 });

// Excel: una fila por baja, con quién la reportó y, si se anuló, quién y por qué.
const filas = b.filasExcelBajas(b.ordenarBajas(lista));
assert.equal(filas.length, 4);
assert.deepEqual(filas[0], {
  Empleado: "Carlos Ruiz",
  "Tipo de usuario": "Enfermera",
  "Fecha de baja según RRHH": "30/11/2026",
  "Fecha de baja del SIS": "02/12/2026",
  "Reportado por": "Admin Dos",
  "Reportado el": "02/12/2026 14:00",
  Estado: "Anulada",
  "Anulada por": "Admin Uno",
  "Anulada el": "03/12/2026 08:00",
  "Motivo de anulación": "Era otra persona",
});
assert.equal(filas[2]["Estado"], "Vigente");
assert.equal(filas[2]["Anulada por"], "");
// Un registro que no trae la fecha de RRHH no rompe la tabla ni el Excel.
assert.equal(b.filasExcelBajas([baja({ fechaBajaRrhh: "" })])[0]["Fecha de baja según RRHH"], "");
assert.equal(b.fechaBajaTexto(baja({ fechaBajaRrhh: "" }).fechaBajaRrhh), "—");
assert.equal(filas[3]["Reportado el"], "—");

// ── Rutas ──
assert.equal(acceso.RUTA_SOLICITUDES_SIS, "/dashboard/solicitudes-usuarios-sis");
assert.equal(acceso.RUTA_BAJAS_SIS, "/dashboard/usuarios-sis-deshabilitados");
assert.equal(acceso.RUTA_REPORTAR_BAJA_SIS, "/dashboard/usuarios-sis-deshabilitados/reportar");

// ── Texto común ──
assert.equal(f.coincideTexto("", ["lo que sea"]), true);
assert.equal(f.coincideTexto("perez JOSE", ["José Antonio", "Pérez"]), true, "sin tildes ni mayúsculas, en cualquier orden");
assert.equal(f.coincideTexto("jose ruiz", ["José Antonio", "Pérez"]), false);
assert.equal(f.coincideTexto("x", [null, undefined, 12]), false, "valores vacíos no rompen");
assert.equal(f.fechaRegistro("2026-12-04T03:59:00.000Z"), "03/12/2026");
assert.equal(f.fechaRegistro(null), "—");

// ── Bandeja de solicitudes SIS ──
const v = transpilar("../src/lib/solicitudesSisBandeja.ts", enlazar);
const solicitud = (x) => ({
  id: "s", nombre: "María José Peña", tipoDocumento: "dui", numeroDocumento: "01234567-8", correo: "mj.pena@correo.test", telefono: "70001111",
  cargo: "medico_interno", yaTuvoUsuario: "no", especialidad: "Medicina Interna", esResidente: "si", servicio: "Medicina Interna Hombres",
  autorizadoPor: "Jefatura Uno", estado: "pendiente", creadoEn: "2026-12-01T15:00:00.000Z", actualizadoEn: null, ...x,
});
const sol = solicitud({});

assert.equal(v.cargoSolicitud(sol), "Médico Interno");
assert.equal(v.cargoSolicitud(solicitud({ otroCargo: "Fisioterapista" })), "Fisioterapista", "lo escrito en «otro» manda");
assert.equal(v.cargoSolicitud(solicitud({ cargo: "cargo_viejo" })), "cargo_viejo");
assert.equal(v.documentoSolicitud(sol), "01234567-8");
assert.equal(v.documentoSolicitud(solicitud({ numeroDocumento: null, dui: "07654321-0" })), "07654321-0", "las viejas solo traen dui");
assert.equal(v.documentoSolicitud(solicitud({ numeroDocumento: null })), "—");
assert.equal(v.tipoDocumentoSolicitud(sol), "DUI");
assert.equal(v.tipoDocumentoSolicitud(solicitud({ tipoDocumento: undefined })), "DUI", "sin tipo era DUI");
assert.equal(v.especialidadSolicitud(solicitud({ otraEspecialidad: "Algología" })), "Algología");
assert.equal(v.esSolicitudMedica(sol), true);
assert.equal(v.esSolicitudMedica(solicitud({ cargo: "enfermera" })), false, "las llaves SIS son solo de médicos");

const busca = (texto, x = {}) => v.coincideSolicitudUsuario(solicitud(x), texto);
assert.equal(busca("pena maria"), true);
assert.equal(busca("01234567-8"), true, "DUI con guion");
assert.equal(busca("012345678"), true, "DUI sin guion");
assert.equal(busca("medico interno"), true, "por el nombre del cargo, no por su clave");
assert.equal(busca("hombres"), true, "por servicio");
assert.equal(busca("mj.pena"), true, "por correo");
assert.equal(busca("mjpena1", { usuarioSis: "mjpena1" }), true, "por usuario asignado");
assert.equal(busca("cirugia"), false);
assert.equal(busca(""), true);

const tanda = [
  solicitud({ id: "1" }), solicitud({ id: "2", estado: "creado" }), solicitud({ id: "3", estado: "creado" }),
  solicitud({ id: "4", estado: "rechazado" }), solicitud({ id: "5", estado: "estado_desconocido" }),
];
assert.deepEqual(v.contarPorEstado(tanda, v.ESTADOS_SOLICITUD_SIS), { todas: 5, pendiente: 1, en_proceso: 0, creado: 2, rechazado: 1 });
assert.deepEqual(v.contarPorEstado([], v.ESTADOS_SOLICITUD_SIS), { todas: 0, pendiente: 0, en_proceso: 0, creado: 0, rechazado: 0 });
assert.deepEqual(v.filtrarPorEstado(tanda, "creado").map((x) => x.id), ["2", "3"]);
assert.deepEqual(v.filtrarPorEstado(tanda, "todas").map((x) => x.id), ["1", "2", "3", "4", "5"]);
assert.deepEqual(v.filtrarPorEstado(tanda, "en_proceso"), []);

// Excel de creados: las mismas columnas de siempre.
const [filaExcel] = v.filasExcelCreados([solicitud({
  estado: "creado", usuarioSis: "mjpena1", numeroJunta: "12345",
  llavesSisEnviadasPorNombre: "Admin Uno", llavesSisEnviadasEn: "2026-12-02T16:30:00.000Z",
})]);
assert.deepEqual(Object.keys(filaExcel), [
  "Fecha de solicitud", "Nombre", "Tipo de documento", "N° de documento", "Correo", "Teléfono", "Tipo de empleado", "Junta / registro",
  "Usuario SIS previo", "Especialidad", "Médico residente", "Servicio", "Jefatura que autoriza", "Usuario asignado en SIS", "Llaves SIS enviadas",
]);
assert.equal(filaExcel["Fecha de solicitud"], "01/12/2026 09:00");
assert.equal(filaExcel["Tipo de empleado"], "Médico Interno");
assert.equal(filaExcel["Usuario SIS previo"], "No");
assert.equal(filaExcel["Médico residente"], "Sí");
assert.equal(filaExcel["Llaves SIS enviadas"], "Admin Uno · 02/12/2026 10:30");
assert.equal(v.filasExcelCreados([sol])[0]["Llaves SIS enviadas"], "");

assert.equal(v.tamanoArchivo(0), "");
assert.equal(v.tamanoArchivo(null), "");
assert.equal(v.tamanoArchivo(2048), "2 KB");
assert.equal(v.tamanoArchivo(1024 * 1024 * 2.5), "2.5 MB", "los megas se dividen como megas");

// Reposiciones de firma.
const reposicion = { id: "r", medicoNombre: "Óscar Núñez", medicoJvpm: "9988", medicoServicios: ["UCI Adultos", "Emergencia"], estado: "pendiente", creadoEn: null, actualizadoEn: null };
assert.equal(v.serviciosReposicion(reposicion), "UCI Adultos / Emergencia");
assert.equal(v.serviciosReposicion({}), "");
assert.equal(v.coincideReposicion(reposicion, "oscar nunez"), true);
assert.equal(v.coincideReposicion(reposicion, "9988"), true);
assert.equal(v.coincideReposicion(reposicion, "emergencia"), true);
assert.equal(v.coincideReposicion(reposicion, "pediatria"), false);
assert.equal(v.admiteRespaldoReposicion("llave_generada"), true);
assert.equal(v.admiteRespaldoReposicion("entregada"), true);
assert.equal(v.admiteRespaldoReposicion("en_proceso"), false, "sin llave generada no hay qué respaldar");
assert.deepEqual(v.contarPorEstado([reposicion], v.ESTADOS_REPOSICION_SIS), { todas: 1, pendiente: 1, en_proceso: 0, llave_generada: 0, entregada: 0, rechazada: 0 });

// ── Menú ──
const registro = transpilar("../src/lib/navRegistro.ts");
const nadie = new Proxy({}, { get: () => () => false });
const nav = transpilar("../src/lib/navEsdomed.ts", (r) => (r === "@/lib/navRegistro" ? registro : r === "@/lib/accesoSis" ? acceso : ["@/lib/accesoUnificaciones", "@/lib/accesoCertificacionesRnpn"].includes(r) ? transpilar(`${r.replace("@", "../src")}.ts`) : r === "lucide-react" ? {} : nadie));
const pendientes = { solicitudesSis: 4 };
const menu = (role) => nav.navItemsEsdomed({ uid: "u", role }, pendientes);

// DIMES: Inicio y sus tres consultas, sueltas (sin grupo).
assert.deepEqual(menu("medico_licenciado_dimes").map((i) => [i.label, i.href, i.group, i.badge]), [
  ["Inicio", "/dashboard", undefined, undefined],
  ["Solicitudes SIS", "/dashboard/solicitudes-usuarios-sis", undefined, 4],
  ["Usuarios SIS deshabilitados", "/dashboard/usuarios-sis-deshabilitados", undefined, undefined],
  ["Unificación de expedientes", "/dashboard/unificaciones", undefined, undefined],
]);
// Admin y asistente: el grupo SIS con las dos; ya no van en Administración.
for (const role of ["admin", "asistente_esdomed"]) {
  const grupoSis = menu(role).filter((i) => i.group === "SIS");
  assert.deepEqual(grupoSis.map((i) => i.label), ["Solicitudes SIS", "Usuarios SIS deshabilitados"], role);
  assert.equal(grupoSis[0].badge, 4, "el globo sigue en Solicitudes SIS");
  assert.equal(menu(role).filter((i) => i.href.includes("-sis")).length, 2, "una sola vez cada una");
}
assert.equal(menu("admin").filter((i) => i.group === "Administración").length <= 6, true, "Administración ya no pasa de seis");
assert.equal(menu("esdomed").some((i) => i.group === "SIS"), false, "ESDOMED operativo no gestiona el SIS");

// Lo que DIMES puede abrir sale del mismo menú.
assert.equal(nav.rutaPermitidaDimes("/dashboard"), true);
assert.equal(nav.rutaPermitidaDimes("/dashboard/solicitudes-usuarios-sis"), true);
assert.equal(nav.rutaPermitidaDimes("/dashboard/usuarios-sis-deshabilitados"), true);
assert.equal(nav.rutaPermitidaDimes("/dashboard/usuarios-sis-deshabilitados/reportar"), true, "la pantalla misma lo devuelve a la tabla");
assert.equal(nav.rutaPermitidaDimes("/dashboard/usuarios"), false, "Inicio es exacto: no abre el resto del panel");
assert.equal(nav.rutaPermitidaDimes("/dashboard/unificaciones"), true);
assert.equal(nav.rutaPermitidaDimes("/dashboard/pacientes"), false);
assert.equal(nav.rutaPermitidaDimes("/dashboard/certificaciones-rnpn"), false);
assert.equal(nav.rutaPermitidaDimes("/dashboard/usuarios-sis-deshabilitadosX"), false);

console.log("OK: SIS (usuarios deshabilitados, bandeja de solicitudes y menú)");
