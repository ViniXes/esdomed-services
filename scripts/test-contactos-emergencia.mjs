// Prueba de los contactos de emergencia de Mi perfil
// (src/lib/contactosEmergencia.ts y la API /api/cuenta/contactos-emergencia), con
// un Firestore simulado en memoria: no toca el proyecto real.
// Uso: node scripts/test-contactos-emergencia.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import ts from "typescript";

function cargar(ruta, modulos = {}) {
  const js = ts.transpileModule(readFileSync(new URL(ruta, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const mod = { exports: {} };
  new Function("exports", "module", "require", js)(mod.exports, mod, (n) => {
    if (n in modulos) return modulos[n];
    throw new Error(`módulo no previsto: ${n}`);
  });
  return mod.exports;
}
const m = cargar("../src/lib/contactosEmergencia.ts", {
  "@/lib/consultaExterna/nombres": cargar("../src/lib/consultaExterna/nombres.ts"),
  "@/lib/parentescos": cargar("../src/lib/parentescos.ts"),
  "@/lib/telefono": cargar("../src/lib/telefono.ts"),
});

const rosa = { nombre: "  ROSA  maría de la cruz ", parentesco: "Madre", telefono: "71234567" };

// ── Validación: limpia lo escrito y dice qué campo falta ──
assert.deepEqual(m.validarContacto(rosa), { ok: true, datos: { nombre: "Rosa María de la Cruz", parentesco: "Madre", telefono: "7123-4567" } });
const campo = (x) => m.validarContacto({ ...rosa, ...x }).campo;
assert.equal(campo({ nombre: " " }), "nombre");
assert.equal(campo({ nombre: "7123-4567" }), "nombre", "un número no es un nombre");
assert.equal(campo({ nombre: "a".repeat(m.MAX_NOMBRE_CONTACTO + 1) }), "nombre");
assert.equal(campo({ parentesco: "" }), "parentesco");
assert.equal(campo({ parentesco: "Vecino" }), "parentesco", "solo los de la lista");
assert.equal(campo({ telefono: "" }), "telefono");
assert.equal(campo({ telefono: "1234" }), "telefono");
assert.equal(m.validarContacto({ ...rosa, telefono: "+1 202 555 0100" }).datos.telefono, "+12025550100", "familiar en otro país");
for (const basura of [null, undefined, 3, "x", []]) assert.ok(!m.validarContacto(basura).ok);

// ── Agregar y corregir ──
const uno = m.guardarEnLista([], { ...rosa, rol: "admin" }, "a");
assert.deepEqual(uno.lista, [{ id: "a", nombre: "Rosa María de la Cruz", parentesco: "Madre", telefono: "7123-4567" }], "solo se guardan sus tres datos");
const dos = m.guardarEnLista(uno.lista, { nombre: "José Cruz", parentesco: "Padre", telefono: "7123-4567" }, "b");
assert.deepEqual(dos.lista.map((c) => c.id), ["a", "b"], "el teléfono de casa puede repetirse");
assert.ok(!m.guardarEnLista(dos.lista, { ...rosa, parentesco: "Otros" }, "c").ok, "el mismo contacto dos veces no");

const corregido = m.guardarEnLista(dos.lista, { ...rosa, id: "a", telefono: "22220000" }, "z");
assert.deepEqual(corregido.lista.map((c) => [c.id, c.telefono]), [["a", "2222-0000"], ["b", "7123-4567"]], "se corrige en su lugar");
assert.ok(m.guardarEnLista(dos.lista, { ...rosa, id: "a" }, "z").ok, "guardar sin cambios no choca consigo mismo");
assert.ok(!m.guardarEnLista(dos.lista, { ...rosa, id: "borrado" }, "z").ok, "uno quitado en otra pestaña no reaparece");

// ── Tope ──
const llena = Array.from({ length: m.MAX_CONTACTOS_EMERGENCIA }, (_, i) => ({ id: `c${i}`, nombre: `Contacto ${"abcde"[i]}`, parentesco: "Otros", telefono: "2222-0000" }));
assert.ok(!m.guardarEnLista(llena, rosa, "n").ok);
assert.ok(m.guardarEnLista(llena, { ...rosa, id: "c0" }, "n").ok, "con la lista llena se puede corregir");

assert.equal(m.enlaceLlamada("7123-4567"), "tel:71234567");
assert.equal(m.enlaceLlamada("+12025550100"), "tel:+12025550100");

// ── API: cada quien ve y escribe los suyos; los de otro, solo el admin los ve ──
const base = {
  usuarios: {
    ana: { role: "esdomed" }, beto: { role: "medico" }, jefa: { role: "admin" }, asistente: { role: "asistente_esdomed" },
    baja: { role: "esdomed", activo: false }, compartida: { role: "enfermeria", generico: true }, tv: { role: "pantalla_ce" },
  },
  contactos_emergencia: {},
};
class NextResponse {
  static json(cuerpo, init = {}) { return Object.assign(new NextResponse(), { status: init.status ?? 200, headers: init.headers ?? {}, cuerpo }); }
}
const doc = (c, id) => ({ c, id, get: async () => ({ data: () => base[c]?.[id] }) });
const api = cargar("../src/app/api/cuenta/contactos-emergencia/route.ts", {
  "node:crypto": { randomUUID },
  "next/server": { NextResponse },
  "firebase-admin/firestore": { FieldValue: { serverTimestamp: () => "ahora" } },
  "@/lib/firebase-admin": {
    adminAuth: { verifyIdToken: async (t) => { if (!t.startsWith("sesion-")) throw new Error("token"); return { uid: t.slice(7) }; } },
    adminDb: {
      collection: (c) => ({ doc: (id) => doc(c, id) }),
      runTransaction: (f) => f({ get: (ref) => ref.get(), set: (ref, datos) => { base[ref.c][ref.id] = datos; } }),
    },
  },
  "@/lib/cuenta": cargar("../src/lib/cuenta.ts", { "@/lib/cuidadosCriticos": { TIPO_MEDICO_CRITICO_LABEL: {} } }),
  "@/lib/contactosEmergencia": m,
});
const pedir = (metodo, quien, consulta = "", contacto) => api[metodo]({
  headers: { get: (h) => (h === "Authorization" && quien ? `Bearer ${quien}` : null) },
  nextUrl: { searchParams: new URLSearchParams(consulta) },
  json: async () => ({ contacto }),
});

for (const metodo of ["GET", "POST", "DELETE"]) {
  assert.equal((await pedir(metodo, null, "id=x", rosa)).status, 401, `${metodo} sin sesión`);
  assert.equal((await pedir(metodo, "falso", "id=x", rosa)).status, 401);
  for (const quien of ["baja", "compartida", "tv", "sin-perfil"]) {
    assert.equal((await pedir(metodo, `sesion-${quien}`, "id=x", rosa)).status, 403, `${metodo} ${quien}`);
  }
}
assert.deepEqual(base.contactos_emergencia, {}, "nada de lo anterior escribió");

assert.deepEqual((await pedir("GET", "sesion-ana")).cuerpo, { contactos: [] });
const alta = await pedir("POST", "sesion-ana", "", rosa);
assert.equal(alta.status, 200);
const idRosa = alta.cuerpo.contactos[0].id;
const malo = await pedir("POST", "sesion-ana", "", { ...rosa, telefono: "12" });
assert.deepEqual([malo.status, malo.cuerpo.campo], [400, "telefono"]);

assert.equal((await pedir("GET", "sesion-ana")).cuerpo.contactos.length, 1);
assert.equal((await pedir("GET", "sesion-ana")).headers["Cache-Control"], "private, no-store");
assert.equal((await pedir("GET", "sesion-jefa", "uid=ana")).cuerpo.contactos.length, 1, "el admin los ve en la ficha");
for (const quien of ["beto", "asistente"]) {
  const r = await pedir("GET", `sesion-${quien}`, "uid=ana");
  assert.deepEqual([r.status, r.cuerpo.contactos], [403, undefined], `${quien} no ve los de otra persona`);
}
// La dirección no permite escribir los de otra persona, ni siquiera al admin.
await pedir("POST", "sesion-jefa", "uid=ana", { nombre: "Otro Nombre", parentesco: "Padre", telefono: "22220000" });
await pedir("DELETE", "sesion-jefa", `uid=ana&id=${idRosa}`);
assert.deepEqual(base.contactos_emergencia.ana.contactos.map((c) => c.id), [idRosa]);
assert.equal(base.contactos_emergencia.jefa.contactos.length, 1);

assert.equal((await pedir("DELETE", "sesion-ana")).status, 400);
assert.deepEqual((await pedir("DELETE", "sesion-ana", `id=${idRosa}`)).cuerpo, { contactos: [] });

console.log("Contactos de emergencia: bien.");
