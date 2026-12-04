// node scripts/test-horas-programadas.mjs
// Programación de horas de RRHH (metas del plan de trabajo) y su cotejo con el
// calendario de días no laborables de los administrativos.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function cargar(ruta) {
  const fuente = readFileSync(new URL(ruta, import.meta.url), "utf8");
  const js = ts.transpileModule(fuente, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const modulo = { exports: {} };
  new Function("exports", "module", js)(modulo.exports, modulo);
  return modulo.exports;
}

const { horasProgramadas, aniosProgramados, textoNumeroHoras } = cargar("../src/lib/esdomed/horasProgramadas.ts");
const { esDiaNoLaboralAdministrativo } = cargar("../src/lib/esdomed/calendario-plan.ts");

// Valores del PDF oficial de 2027.
assert.deepEqual(horasProgramadas(2027, 1), { administrativo: 160, operativo: 160 });
assert.deepEqual(horasProgramadas(2027, 3), { administrativo: 136, operativo: 176 });
assert.deepEqual(horasProgramadas(2027, 8), { administrativo: 136, operativo: 160 });
assert.deepEqual(horasProgramadas(2027, 12), { administrativo: 136, operativo: 184 });
assert.equal(horasProgramadas(2026, 12), null, "2026 no tiene programación cargada");
assert.equal(horasProgramadas(2027, 0), null);
assert.equal(horasProgramadas(2027, 13), null);

const totales = { 2027: { administrativo: 1912, operativo: 2024 } };

for (const anio of aniosProgramados()) {
  let admin = 0;
  let operativo = 0;
  for (let mes = 1; mes <= 12; mes++) {
    const h = horasProgramadas(anio, mes);
    assert.ok(h, `${anio}-${mes} sin horas`);
    admin += h.administrativo;
    operativo += h.operativo;

    // El administrativo trabaja 8 h cada día laborable del calendario del plan:
    // si no cuadra, el calendario (asuetos, vacaciones) y RRHH no coinciden.
    const dias = new Date(anio, mes, 0).getDate();
    let laborables = 0;
    for (let dia = 1; dia <= dias; dia++) {
      if (!esDiaNoLaboralAdministrativo(anio, mes, dia)) laborables++;
    }
    assert.equal(
      laborables * 8,
      h.administrativo,
      `${anio}-${String(mes).padStart(2, "0")}: el calendario da ${laborables} días (${laborables * 8} h) y RRHH programa ${h.administrativo} h. ` +
        "Revisa DIAS_NO_LABORALES_ADMIN_ADICIONALES en calendario-plan.ts.",
    );
  }
  if (totales[anio]) {
    assert.equal(admin, totales[anio].administrativo, `total administrativo ${anio}`);
    assert.equal(operativo, totales[anio].operativo, `total operativo ${anio}`);
  }
}

// El lunes después de Pascua de 2027 no se trabaja (vacación de Semana Santa de RRHH).
assert.equal(esDiaNoLaboralAdministrativo(2027, 3, 29), true);
assert.equal(esDiaNoLaboralAdministrativo(2027, 3, 30), false);

// "Número de horas" impreso: manda la etiqueta escrita; si no, las metas.
assert.equal(textoNumeroHoras({ numeroHoras: "168 ADMIN / 168 OPERATIVO", metaHorasAdmin: 1, metaHorasOperativas: 2 }), "168 ADMIN / 168 OPERATIVO");
assert.equal(textoNumeroHoras({ numeroHoras: "  ", metaHorasAdmin: 160, metaHorasOperativas: 176 }), "160 administrativo / 176 operativo");
assert.equal(textoNumeroHoras({ metaHorasAdmin: 160, metaHorasOperativas: "" }), "160 administrativo");
assert.equal(textoNumeroHoras({ metaHorasAdmin: "", metaHorasOperativas: "" }), "—");
assert.equal(textoNumeroHoras({}), "—");

console.log("ok: programación de horas", aniosProgramados().join(", "), "cuadra con el calendario del plan");
