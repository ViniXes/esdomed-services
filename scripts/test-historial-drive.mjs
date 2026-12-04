#!/usr/bin/env node
// Prueba de src/lib/productividad/historialDrive.ts: node scripts/test-historial-drive.mjs
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import ts from "typescript";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fuente = readFileSync(resolve(ROOT, "src/lib/productividad/historialDrive.ts"), "utf8");
const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const m = { exports: {} };
new Function("exports", "module", "require", js)(m.exports, m, () => ({}));
const hd = m.exports;

// Fechas: con y sin hora; las inválidas se omiten.
assert.deepEqual(hd.leerFechaSheet("5/1/2027 14:30"), { mes: "2027-01", fecha: "2027-01-05T14:30:00.000Z" });
assert.deepEqual(hd.leerFechaSheet(" 31/12/2026 "), { mes: "2026-12", fecha: "2026-12-31T00:00:00.000Z" });
for (const malo of ["", "ayer", "2026-12-01", "31/02/2026", "12/2026", "1/13/2026"]) assert.equal(hd.leerFechaSheet(malo), null, malo);

// Filas: encabezado fuera, sin fecha o sin responsable se omiten.
const filas = [
  ["Fecha", "Expediente", "Responsable"],
  ["01/12/2026 08:00", "x", "Ana López"],
  ["15/12/2026", "x", " Ana López "],
  ["02/01/2027 07:10", "x", "Luis Pérez"],
  ["", "x", "Sin fecha"],
  ["03/01/2027", "x", ""],
  ["sin fecha", "x", "Otro"],
  [],
];
const porMes = hd.registrosPorMes(filas);
assert.equal(porMes.get("2026-12").length, 2);
assert.equal(porMes.get("2027-01").length, 1);
assert.equal(porMes.size, 2);

// Archivo anual: solo los meses indicados; ida y vuelta sin perder registros.
porMes.set("2026-11", [{ nombre: "Luis Pérez", fecha: "2026-11-30T23:59:00.000Z" }]);
const archivo = hd.aArchivoDrive(2026, "carpetas", ["2026-12", "2026-11"], porMes);
assert.equal(archivo.total, 3);
assert.deepEqual(archivo.meses, ["2026-11", "2026-12"]);
assert.deepEqual(Object.keys(archivo.porNombre).sort(), ["Ana López", "Luis Pérez"]);
assert.deepEqual(hd.registrosArchivadosDelMes(archivo, "2026-12"), porMes.get("2026-12"));
assert.deepEqual(hd.registrosArchivadosDelMes(archivo, "2026-11"), porMes.get("2026-11"));
assert.equal(hd.registrosArchivadosDelMes(archivo, "2026-10"), null);
assert.equal(hd.aArchivoDrive(2026, "carpetas", ["2026-11"], porMes).total, 1);

// Hoja por año: un año sin hoja propia usa la anterior más cercana.
const hojas = { 2026: { spreadsheetId: "A", gids: {} }, 2028: { spreadsheetId: "C", gids: {} } };
assert.equal(hd.hojaDriveDelAnio(2026, hojas).spreadsheetId, "A");
assert.equal(hd.hojaDriveDelAnio(2027, hojas).spreadsheetId, "A");
assert.equal(hd.hojaDriveDelAnio(2029, hojas).spreadsheetId, "C");
assert.equal(hd.hojaDriveDelAnio(2025, hojas).spreadsheetId, "A");
assert.ok(hd.csvUrlDrive(2027, "carpetas").includes("gid=44016251"));

// Validaciones y meses cerrados.
assert.ok(hd.esMes("2027-01") && !hd.esMes("2027-13") && !hd.esMes("2027-1"));
assert.ok(hd.esHojaDrive("consentimientos") && !hd.esHojaDrive("otra"));
assert.equal(hd.idArchivoDrive(2026, "carpetas"), "2026_carpetas");
assert.ok(hd.mesCerrado("2026-11", "2026-12-04"));
assert.ok(!hd.mesCerrado("2026-12", "2026-12-04"));
assert.ok(hd.mesCerrado("2026-12", "2027-01-01"));

// Respaldo anual automático: solo el año anterior incompleto, nunca antes de la primera hoja.
assert.equal(hd.anioPorRespaldar("2027-01-01", undefined), 2026);
assert.equal(hd.anioPorRespaldar("2027-03-10", ["2026-01", "2026-11"]), 2026);
assert.equal(hd.anioPorRespaldar("2027-01-01", Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`)), null);
assert.equal(hd.anioPorRespaldar("2026-12-04", undefined), null);
assert.equal(hd.mesesCerradosDelAnio(2026, "2027-01-01").length, 12);
assert.equal(hd.mesesCerradosDelAnio(2026, "2026-12-04").length, 11);

console.log("✅ test-historial-drive: todo bien");
