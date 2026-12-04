// Comprueba el año de las fichas UCI / UCIN (el campo MES solo guarda el nombre).
// Uso: node scripts/test-anio-cuidados-criticos.mjs
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url, { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } });
const { anioFichaCuidadosCriticos, anioMasRecienteDelMes, anioParaFechaIngreso, aniosDeFichas, completarAnioCorto, fechaFichaNoPermitida, fichaEnAnio } =
  await jiti.import("../src/lib/fechasCuidadosCriticos.ts");

const ficha = (mes, fecha, creadoEn) => ({ datos: { mes, fecha_ingreso_al_servicio: fecha }, creadoEn });

// Año de la ficha: el de su fecha de ingreso.
assert.equal(anioFichaCuidadosCriticos(ficha("ENERO", "2026-01-15")), 2026);
assert.equal(anioFichaCuidadosCriticos(ficha("ENERO", "2027-01-15")), 2027);
assert.equal(anioFichaCuidadosCriticos(ficha("DICIEMBRE", "2027-01-03")), 2026);
assert.equal(anioFichaCuidadosCriticos(ficha("ENERO", "2026-12-30")), 2027);
assert.equal(anioFichaCuidadosCriticos(ficha("MARZO", "", "2026-03-04T10:00:00.000Z")), 2026);
assert.equal(anioFichaCuidadosCriticos(ficha("MARZO", "")), null);

// Filtro y opciones.
assert.equal(fichaEnAnio(ficha("ENERO", "2026-01-15"), 2027), false);
assert.equal(fichaEnAnio(ficha("ENERO", "2026-01-15"), "todos"), true);
assert.equal(fichaEnAnio(ficha("ENERO", ""), 2027), true);
const enero2027 = new Date(2027, 0, 10);
assert.deepEqual(aniosDeFichas([ficha("MAYO", "2026-05-01")], "todos", enero2027), [2027, 2026]);

// En enero 2027, "diciembre" es 2026 y "enero" es 2027.
assert.equal(anioMasRecienteDelMes(11, enero2027), 2026);
assert.equal(anioMasRecienteDelMes(0, enero2027), 2027);

// Calendario de la fecha de ingreso.
assert.equal(anioParaFechaIngreso(11, "2027-01-10", enero2027), 2026); // valor por defecto de hoy
assert.equal(anioParaFechaIngreso(11, "2027-12-10", enero2027), 2026); // futuro
assert.equal(anioParaFechaIngreso(11, "", enero2027), 2026);
assert.equal(anioParaFechaIngreso(0, "2026-01-10", enero2027), 2026); // ficha del año pasado
assert.equal(anioParaFechaIngreso(0, "2027-01-05", enero2027), 2027);

// Año escrito con dos dígitos: antes terminaba guardado como 01/08/1926.
assert.equal(completarAnioCorto("0026-08-24"), "2026-08-24");
assert.equal(completarAnioCorto("2026-08-24"), "2026-08-24");
assert.equal(anioParaFechaIngreso(7, "0026-08-24", enero2027), 2026);
assert.equal(anioParaFechaIngreso(7, "1926-08-01", enero2027), 2026);

// Fechas que no se dejan guardar.
const hoy2026 = new Date(2026, 11, 4);
assert.equal(fechaFichaNoPermitida("1926-08-01", "", hoy2026), true);
assert.equal(fechaFichaNoPermitida("1926-08-01", "1926-08-01", hoy2026), true);
assert.equal(fechaFichaNoPermitida("2024-12-31", "", hoy2026), true);
assert.equal(fechaFichaNoPermitida("2025-01-01", "", hoy2026), false);
assert.equal(fechaFichaNoPermitida("2026-12-04", "", hoy2026), false);
assert.equal(fechaFichaNoPermitida("2026-12-05", "", hoy2026), true);
assert.equal(fechaFichaNoPermitida("20261-08-01", "", hoy2026), true);
assert.equal(fechaFichaNoPermitida("No registrado", "", hoy2026), false);
// Estancia larga ya guardada: se sigue pudiendo trabajar la ficha.
assert.equal(fechaFichaNoPermitida("2025-01-08", "2025-01-08", enero2027), false);
assert.equal(fechaFichaNoPermitida("2025-01-08", "", enero2027), true);

console.log("Año de fichas UCI / UCIN: pruebas aprobadas");
