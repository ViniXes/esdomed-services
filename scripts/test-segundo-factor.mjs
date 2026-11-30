// Prueba de la verificación en 2 pasos (src/lib/segundoFactor.ts) y de las
// reglas puras de Mi perfil (src/lib/cuenta.ts), sin Firebase: firebase/auth
// se reemplaza por dobles que registran las llamadas.
// Uso: node scripts/test-segundo-factor.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);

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

const cuenta = cargar("../src/lib/cuenta.ts", {
  "@/lib/cuidadosCriticos": { TIPO_MEDICO_CRITICO_LABEL: { uci: "Médico UCI" } },
});

// ── Dobles de firebase/auth ─────────────────────────────────────────────────
const llamadas = [];
let reautenticacion = async () => {};
const firebaseAuth = {
  TotpMultiFactorGenerator: {
    FACTOR_ID: "totp",
    assertionForSignIn: (uid, codigo) => ({ tipo: "signin", uid, codigo }),
    assertionForEnrollment: (secreto, codigo) => ({ tipo: "enroll", secreto, codigo }),
    generateSecret: async (sesion) => ({ secretKey: "JBSWY3DPEHPK3PXPJBSWY3DP", sesion, generateQrCodeUrl: (c, e) => `otpauth://totp/${e}:${c}?secret=X&issuer=${e}` }),
  },
  EmailAuthProvider: { credential: (email, clave) => ({ email, clave }) },
  getMultiFactorResolver: (_auth, err) => err.resolver,
  multiFactor: (user) => ({
    enrolledFactors: user.factores,
    getSession: async () => "sesion-mfa",
    enroll: async (a, nombre) => { llamadas.push(["enroll", a, nombre]); user.factores.push({ uid: "nuevo", factorId: "totp" }); },
    unenroll: async (f) => { llamadas.push(["unenroll", f.uid]); user.factores = user.factores.filter((x) => x !== f); },
  }),
  reauthenticateWithCredential: (...a) => reautenticacion(...a),
};
const sf = cargar("../src/lib/segundoFactor.ts", { "firebase/auth": firebaseAuth, "@/lib/cuenta": cuenta });

// ── Quién puede y quién debe ───────────────────────────────────────────────
assert.equal(sf.puedeUsar2FA(null), false, "anónima / sin perfil");
assert.equal(sf.puedeUsar2FA({ role: "medico" }), true);
assert.equal(sf.puedeUsar2FA({ role: "enfermeria", generico: true }), false, "genérica");
assert.equal(sf.puedeUsar2FA({ role: "consulta_externa", generico: true }), false, "estación CE");
assert.equal(sf.puedeUsar2FA({ role: "pantalla_ce" }), false);
assert.equal(sf.puedeUsar2FA({ role: "mensajes_ce" }), false);
assert.deepEqual([...sf.ROLES_QUE_EXIGEN_2FA], [], "fase 1: nadie obligado");
assert.equal(sf.exige2FA({ role: "admin" }), false);
assert.equal(sf.exige2FA({ role: "admin" }, ["admin"]), true);
assert.equal(sf.exige2FA({ role: "esdomed", generico: true }, ["esdomed"]), false, "las exentas nunca se obligan");
assert.equal(sf.RUTA_2FA_OBLIGATORIA, "/mi-perfil?2fa=obligatoria#seguridad");

// ── Código ──────────────────────────────────────────────────────────────────
assert.equal(sf.limpiarCodigo("123 456"), "123456");
assert.equal(sf.limpiarCodigo("12a3-4567"), "123456");
assert.equal(sf.codigoCompleto("123456"), true);
assert.equal(sf.codigoCompleto("12345"), false);
assert.equal(sf.claveEnGrupos("JBSWY3DPEHPK3PXP"), "JBSW Y3DP EHPK 3PXP");

// ── Factores ────────────────────────────────────────────────────────────────
const usuario = { email: "ana@hnes.test", factores: [{ uid: "p1", factorId: "phone" }] };
assert.equal(sf.tiene2FA(usuario), false, "un factor de teléfono no cuenta como TOTP");
usuario.factores.push({ uid: "t1", factorId: "totp" });
assert.equal(sf.tiene2FA(usuario), true);
assert.equal(sf.tiene2FA(null), false);

// ── Login: segundo paso ─────────────────────────────────────────────────────
const resolver = {
  hints: [{ uid: "p1", factorId: "phone" }, { uid: "t1", factorId: "totp" }],
  resolveSignIn: async (a) => ({ ok: true, a }),
};
assert.equal(sf.resolverSegundoPaso({}, { code: "auth/invalid-credential" }), null);
assert.equal(sf.resolverSegundoPaso({}, { code: "auth/multi-factor-auth-required", resolver }), resolver);
assert.equal(sf.pistaTotp(resolver).uid, "t1");
const r = await sf.completarSegundoPaso(resolver, "654321");
assert.deepEqual(r.a, { tipo: "signin", uid: "t1", codigo: "654321" }, "usa el factor TOTP, no el de teléfono");
await assert.rejects(sf.completarSegundoPaso({ hints: [{ uid: "p1", factorId: "phone" }] }, "1"), { code: "esdomed/sin-totp" });

// ── Reautenticación ─────────────────────────────────────────────────────────
reautenticacion = async (_u, cred) => { llamadas.push(["reauth", cred.clave]); };
await sf.reautenticar({}, usuario, "clave");
assert.deepEqual(llamadas.pop(), ["reauth", "clave"]);
reautenticacion = async () => { throw { code: "auth/multi-factor-auth-required", resolver }; };
await assert.rejects(sf.reautenticar({}, usuario, "clave"), { code: "esdomed/requiere-codigo" }, "con 2FA y sin código, lo pide");
await sf.reautenticar({}, usuario, "clave", "111222");
reautenticacion = async () => { throw { code: "auth/wrong-password" }; };
await assert.rejects(sf.reautenticar({}, usuario, "mala", "111222"), { code: "auth/wrong-password" });
await assert.rejects(sf.reautenticar({}, { factores: [] }, "x"), { code: "esdomed/sin-correo" });

// ── Activar y quitar ────────────────────────────────────────────────────────
const nueva = { email: "b@hnes.test", factores: [] };
const secreto = await sf.generarSecreto(nueva);
assert.equal(secreto.sesion, "sesion-mfa");
assert.equal(sf.nombreCuentaTotp({ username: "ana.lopez" }, nueva), "ana.lopez");
assert.equal(sf.nombreCuentaTotp({}, nueva), "b@hnes.test");
assert.equal(sf.urlQr(secreto, "ana.lopez"), "otpauth://totp/ESDOMED HNES:ana.lopez?secret=X&issuer=ESDOMED HNES");
await sf.enrolarTotp(nueva, secreto, "123456");
assert.deepEqual(llamadas.pop(), ["enroll", { tipo: "enroll", secreto, codigo: "123456" }, "App de autenticación"]);
assert.equal(sf.tiene2FA(nueva), true);
await sf.quitarTotp(nueva);
assert.deepEqual(llamadas.pop(), ["unenroll", "nuevo"]);
assert.equal(sf.tiene2FA(nueva), false);

// ── Mensajes ────────────────────────────────────────────────────────────────
const msj = (code) => sf.mensajeError2FA({ code });
assert.match(msj("auth/invalid-verification-code"), /hora de tu celular/);
assert.equal(msj("auth/unverified-email"), "Pide al administrador que habilite tu cuenta para la verificación en 2 pasos.");
assert.match(msj("auth/operation-not-allowed"), /aún no está habilitada/);
assert.match(msj("auth/totp-challenge-timeout"), /Vuelve a empezar/);
assert.equal(msj("auth/wrong-password"), "La contraseña no es correcta.");
assert.match(msj("lo-que-sea"), /No se pudo completar/);

// ── QR real (la dependencia qrcode genera la imagen) ───────────────────────
const QRCode = require("qrcode");
const png = await QRCode.toDataURL("otpauth://totp/ESDOMED%20HNES:ana.lopez?secret=JBSWY3DPEHPK3PXP&issuer=ESDOMED%20HNES", { margin: 1, width: 220 });
assert.ok(png.startsWith("data:image/png;base64,"));

// ── Mi perfil (lib/cuenta) ──────────────────────────────────────────────────
assert.equal(cuenta.iniciales("Ana María López Gómez"), "AL");
assert.equal(cuenta.iniciales("Carlos Pérez"), "CP");
assert.equal(cuenta.iniciales("Admin"), "A");
assert.equal(cuenta.iniciales(""), "?");
assert.equal(cuenta.rutaInicio("agenda_ce"), "/consulta-externa/citas-2027");
assert.equal(cuenta.rutaInicio("esdomed"), "/dashboard");
assert.equal(cuenta.rutaInicio(undefined), "/dashboard");
assert.equal(cuenta.validarCorreoPersonal("ana@ejemplo.com"), null);
assert.match(cuenta.validarCorreoPersonal("x@medico.esdomed.local"), /correo real/);
assert.match(cuenta.validarCorreoPersonal("sin-arroba"), /no es válido/);
assert.match(cuenta.validarCorreoPersonal("Ana@Ejemplo.com ", "ana@ejemplo.com"), /ya es tu correo/);
assert.equal(cuenta.validarArchivoFoto({ type: "image/webp", size: 1000 }), null);
assert.match(cuenta.validarArchivoFoto({ type: "image/gif", size: 1000 }), /JPG, PNG o WEBP/);
assert.match(cuenta.validarArchivoFoto({ type: "image/png", size: 20 * 1024 * 1024 }), /demasiado grande/);

console.log("✅ test-segundo-factor: todo bien");
