// Comprueba la matriz mensual de UCI / UCIN que se copia a Drive.
// Uso: node scripts/test-matriz-drive-uci.mjs
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { calcularMatrizDrive, columnaDrive, textoParaPegar } = await jiti.import("../src/lib/matrizDriveCuidadosCriticos.ts");

const UCI = "Unidad de cuidados intensivos General 1 Adultos";
const OTRA_UCI = "Unidad de Cuidados Neurointensivos Adultos";
const UCIN = "Unidad de Cuidados Intermedios Adultos MINSAL";
const ficha = (servicio, datos) => ({ servicio, datos });

const fichas = [
  // CVC y VM a la vez, complicación por ambos y las dos marcas de úlcera: cuenta una vez.
  ficha(UCI, {
    fecha_ingreso_al_servicio: "2026-10-02", fecha_egreso_del_servicio: "2026-11-04",
    colocacion_cvc_en_uci: "SI", vmi_dias: "5",
    complicaciones_por_colocacion_cvc: "SI", complicaciones_pleuro_pulmonares_por_vm: "SI",
    ulceras_ppor_decubito_desarrolladas_en_uci: "SI", alta_con_ulcera: "SI",
    extubacion_exitosa: "SI", apache_ii_ingreso: "14", neum_asoci_a_vm: "SI",
  }),
  // Solo CVC.
  ficha(OTRA_UCI, { fecha_ingreso_al_servicio: "2026-10-10", colocacion_cvc_antes_de_uci: "SI", reingreso_72_horas: "SI" }),
  // Solo VM, no admitido a tiempo.
  ficha(UCI, {
    fecha_ingreso_al_servicio: "2026-10-31", intubacion_en_uci: "SI", vmi_dias: "3",
    paciente_amerito_ingreso_a_uci_y_no_fue_admitido_oportunamente: "SI",
  }),
  // UCIN: nunca entra en el total de UCI.
  ficha(UCIN, { fecha_ingreso_al_servicio: "2026-10-05", vmi_dias: "9" }),
];

const valores = (bloques, mes) => Object.fromEntries(bloques.flat().map(fila => [fila.fila, fila.valores[mes - 1]]));
const uci = calcularMatrizDrive(fichas, { anio: 2026, unidad: "uci", servicio: "todos" });

assert.deepEqual(uci.map(bloque => bloque.map(fila => fila.fila)), [[83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 93, 94], [145, 146]]);
assert.deepEqual(valores(uci, 10), {
  83: 1, 84: 3, 85: 0, 86: 0, 87: 1, 88: 1, 89: 0, 90: 2, 91: 1, 92: 3, 93: 1, 94: 4, 145: 1, 146: 8,
});
// La úlcera se cuenta por mes de egreso y una sola vez por paciente.
assert.equal(valores(uci, 11)[85], 1);

const ucin = calcularMatrizDrive(fichas, { anio: 2026, unidad: "ucin", servicio: "todos" });
assert.equal(valores(ucin, 10)[84], 1);
assert.equal(valores(ucin, 10)[146], 9);
const uno = calcularMatrizDrive(fichas, { anio: 2026, unidad: "uci", servicio: OTRA_UCI });
assert.equal(valores(uno, 10)[84], 1);

assert.equal(columnaDrive(1), "D");
assert.equal(columnaDrive(12), "O");
assert.equal(textoParaPegar(uci[1], 10, 10), "1\n8");
assert.equal(textoParaPegar(uci[1], 10, 11), "1\t0\n8\t0");
assert.equal(textoParaPegar([uci[0][1]], 9, 11), "0\t3\t0");

console.log("Matriz UCI / UCIN para Drive: pruebas aprobadas");
