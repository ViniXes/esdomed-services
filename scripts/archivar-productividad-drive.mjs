#!/usr/bin/env node
/**
 * Archiva en services el historial de Drive de la productividad (carpetas,
 * actualizaciones, consentimientos y emergencias SIMMOW) de un año, para que la
 * página ya no tenga que descargar la hoja de Google para esos meses.
 *
 * - Descarga las cuatro pestañas de la hoja del año (HOJAS_DRIVE_POR_ANIO en
 *   src/lib/productividad/historialDrive.ts).
 * - Guarda un documento por pestaña y año (4 en total):
 *   productividad_drive_archivo/{YYYY}_{hoja}, con los meses YA CERRADOS del año
 *   y, por responsable, la fecha y hora de cada registro (nada del paciente).
 *   Para esos meses la API lee de Firestore.
 * - Escribe además un Excel de respaldo (resumen por persona y mes + registros
 *   en bruto): productividad-drive-<año>.xlsx en la carpeta actual.
 * - Las filas sin fecha válida o sin responsable se omiten.
 * - Volver a correrlo reescribe los 4 documentos (p. ej. en enero, para sumar
 *   diciembre, o si se agregaron filas tarde).
 *
 * Requisito: service-account.json en la raíz.
 *
 * Uso:
 *   node scripts/archivar-productividad-drive.mjs 2026 --dry-run   # solo reporta y hace el Excel
 *   node scripts/archivar-productividad-drive.mjs 2026             # archiva en Firestore y hace el Excel
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const XLSX = require("xlsx");
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const KEY_PATH = resolve(ROOT, "service-account.json");
const ANIO = Number(process.argv[2]);
const DRY_RUN = process.argv.includes("--dry-run");

if (!Number.isInteger(ANIO) || ANIO < 2020 || ANIO > 2100) {
  console.error("Uso: node scripts/archivar-productividad-drive.mjs <año> [--dry-run]");
  process.exit(1);
}
if (!DRY_RUN && !existsSync(KEY_PATH)) {
  console.error("Falta service-account.json en la raíz.");
  process.exit(1);
}

const fuente = readFileSync(resolve(ROOT, "src/lib/productividad/historialDrive.ts"), "utf8");
const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
const hd = { exports: {} };
new Function("exports", "module", "require", js)(hd.exports, hd, require);
const { HOJAS_DRIVE, COLECCION_ARCHIVO_DRIVE, csvUrlDrive, registrosPorMes, aArchivoDrive, idArchivoDrive, mesCerrado } = hd.exports;

const hoySV = new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(new Date());
const meses = Array.from({ length: 12 }, (_, i) => `${ANIO}-${String(i + 1).padStart(2, "0")}`).filter((m) => mesCerrado(m, hoySV));
if (meses.length === 0) {
  console.error(`Ningún mes de ${ANIO} está cerrado todavía.`);
  process.exit(1);
}

const archivos = []; // { mes, hoja, registros }
const porHoja = {}; // hoja → Map(mes → registros)
for (const hoja of HOJAS_DRIVE) {
  const res = await fetch(csvUrlDrive(ANIO, hoja));
  if (!res.ok) {
    console.error(`No se pudo leer la pestaña ${hoja} (HTTP ${res.status}).`);
    process.exit(1);
  }
  const libro = XLSX.read(await res.text(), { type: "string", raw: true });
  const filas = XLSX.utils.sheet_to_json(libro.Sheets[libro.SheetNames[0]], { header: 1 });
  const porMes = registrosPorMes(filas);
  porHoja[hoja] = porMes;
  for (const mes of meses) archivos.push({ mes, hoja, registros: porMes.get(mes) ?? [] });
}

// Resumen en consola: total por mes y hoja.
console.log(`\nHistorial Drive ${ANIO} — meses cerrados: ${meses[0]} a ${meses.at(-1)}\n`);
console.table(Object.fromEntries(meses.map((mes) => [mes, Object.fromEntries(HOJAS_DRIVE.map((h) => [h, archivos.find((a) => a.mes === mes && a.hoja === h).registros.length]))])));

// Excel de respaldo.
const personas = [...new Set(archivos.flatMap((a) => a.registros.map((r) => r.nombre)))].sort((a, b) => a.localeCompare(b, "es"));
const resumen = [];
for (const nombre of personas) {
  for (const mes of meses) {
    const fila = { Persona: nombre, Mes: mes };
    let total = 0;
    for (const h of HOJAS_DRIVE) {
      const n = archivos.find((a) => a.mes === mes && a.hoja === h).registros.filter((r) => r.nombre === nombre).length;
      fila[h] = n;
      total += n;
    }
    if (total > 0) resumen.push({ ...fila, Total: total });
  }
}
const wb = XLSX.utils.book_new();
XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(resumen), "Resumen por mes");
for (const h of HOJAS_DRIVE) {
  const brutos = archivos
    .filter((a) => a.hoja === h)
    .flatMap((a) => a.registros)
    .map((r) => ({ Fecha: r.fecha.slice(0, 19).replace("T", " "), Responsable: r.nombre }));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(brutos.length ? brutos : [{ Fecha: "", Responsable: "" }]), h);
}
const salida = resolve(process.cwd(), `productividad-drive-${ANIO}.xlsx`);
XLSX.writeFile(wb, salida);
console.log(`\nExcel: ${salida}`);

if (DRY_RUN) {
  console.log("\n--dry-run: no se escribió nada en Firestore.\n");
  process.exit(0);
}

const { default: admin } = await import("firebase-admin");
admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(KEY_PATH, "utf8"))) });
const db = admin.firestore();
const lote = db.batch();
for (const hoja of HOJAS_DRIVE) {
  lote.set(db.collection(COLECCION_ARCHIVO_DRIVE).doc(idArchivoDrive(ANIO, hoja)), {
    ...aArchivoDrive(ANIO, hoja, meses, porHoja[hoja]),
    archivadoEn: admin.firestore.FieldValue.serverTimestamp(),
  });
}
await lote.commit();
console.log(`\n✅ Archivados ${HOJAS_DRIVE.length} documentos de ${ANIO} en ${COLECCION_ARCHIVO_DRIVE} (${meses[0]} a ${meses.at(-1)}).\n`);
