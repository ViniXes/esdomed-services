// Exporta un plan de trabajo a Excel (.xlsx) con el formato oficial del
// hospital (plantillas «Plan_Institucional» y «Plan_Manpower»): encabezado
// HOSPITAL NACIONAL EL SALVADOR / PLAN DE TRABAJO MENSUAL / DEPARTAMENTO,
// cuadrícula con iniciales y número de día, tabla de códigos de horario y
// firmas. Usa exceljs para aplicar bordes, fuentes y la configuración de
// impresión (horizontal, carta, 1 página, márgenes estrechos y centrado), de
// modo que al dar «Imprimir» en Excel la hoja salga completa.

import type { Borders, Cell, Worksheet } from "exceljs";
import type { PlanTrabajo } from "@/types";
import { getHorario, totalHorasFila } from "./horarios";
import { diasDelMesArray, inicialesDeMes, compararFilasPlan } from "./plan";

export type TipoPlan = "institucional" | "manpower";

// Solo necesitamos estos campos para construir la hoja.
type PlanExportable = Pick<PlanTrabajo, "anio" | "mes" | "numeroHoras" | "filas">;

const esMPW = (codigo: string | undefined) => !!codigo?.toUpperCase().includes("MPW");

/** Aplica el filtro institucional/manpower y ordena igual que la impresión. */
function filasOrdenadas(plan: PlanExportable, tipo: TipoPlan) {
  const filas = plan.filas.filter((f) =>
    tipo === "institucional" ? !esMPW(f.codigoMarcacion) : esMPW(f.codigoMarcacion),
  );
  return [...filas].sort(compararFilasPlan);
}

const FUENTE = "Calibri";
const LINEA = { style: "thin" as const, color: { argb: "FF000000" } };
const BORDE: Partial<Borders> = { top: LINEA, left: LINEA, bottom: LINEA, right: LINEA };

function estilo(
  cell: Cell,
  opts: {
    size?: number;
    bold?: boolean;
    h?: "left" | "center" | "right";
    wrap?: boolean;
    borde?: boolean;
  } = {},
) {
  cell.font = { name: FUENTE, size: opts.size ?? 9, bold: !!opts.bold };
  cell.alignment = { horizontal: opts.h ?? "left", vertical: "middle", wrapText: !!opts.wrap };
  if (opts.borde !== false) cell.border = BORDE;
}

/** Combina un rango y le pone borde a todas sus celdas (para que se imprima completo). */
function combinar(ws: Worksheet, r1: number, c1: number, r2: number, c2: number) {
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) ws.getCell(r, c).border = BORDE;
  if (r1 !== r2 || c1 !== c2) ws.mergeCells(r1, c1, r2, c2);
}

/** Construye el libro .xlsx del plan para el tipo indicado. */
export async function construirPlanExcel(plan: PlanExportable, tipo: TipoPlan) {
  const ExcelJS = (await import("exceljs")).default;
  const dias = diasDelMesArray(plan.anio, plan.mes);
  const iniciales = inicialesDeMes(plan.anio, plan.mes);
  const filas = filasOrdenadas(plan, tipo);
  const tipoLabel = tipo === "institucional" ? "Institucional" : "Manpower";

  // Columnas (1-based): A CÓDIGO, B NOMBRE, C PUESTO, D.. días, luego HRS.
  const C_DIA1 = 4;
  const C_HRS = C_DIA1 + dias.length;

  const wb = new ExcelJS.Workbook();
  wb.creator = "ESDOMED Services";
  const ws = wb.addWorksheet(tipoLabel, { views: [{ showGridLines: false }] });

  ws.columns = [
    { width: 9.9 }, // CÓDIGO
    { width: 31 }, // NOMBRE COMPLETO
    { width: 33 }, // PUESTO
    ...dias.map(() => ({ width: 5.3 })),
    { width: 6.9 }, // HRS
  ];

  // ── Encabezado ────────────────────────────────────────────────────────────
  const titulos = [
    "HOSPITAL NACIONAL EL SALVADOR",
    "PLAN DE TRABAJO MENSUAL",
    `DEPARTAMENTO: ESDOMED  —  ${tipoLabel}`,
  ];
  titulos.forEach((t, i) => {
    const r = i + 1;
    combinar(ws, r, 1, r, C_HRS);
    const c = ws.getCell(r, 1);
    c.value = t;
    estilo(c, { size: 8, bold: i < 2 });
    ws.getRow(r).height = 11.25;
  });
  ws.getRow(4).height = 11.25;
  ws.getCell(4, 1).value = `MES: ${plan.mes}`;
  estilo(ws.getCell(4, 1), { size: 8 });
  ws.getCell(4, 2).value = `AÑO: ${plan.anio}`;
  estilo(ws.getCell(4, 2), { size: 8 });
  // NÚMERO DE HORAS ocupa PUESTO + los primeros días para que el texto quepa.
  const cFinHoras = Math.min(C_DIA1 + 9, C_HRS);
  combinar(ws, 4, 3, 4, cFinHoras);
  ws.getCell(4, 3).value = `NÚMERO DE HORAS: ${plan.numeroHoras || "—"}`;
  estilo(ws.getCell(4, 3), { size: 8 });

  // ── Cuadrícula: fila de iniciales + fila de números de día ─────────────────
  const R_INI = 6;
  const R_HEAD = 7;
  ws.getRow(R_INI).height = 14;
  ws.getRow(R_HEAD).height = 18;
  // CÓDIGO / NOMBRE / PUESTO / HRS ocupan las dos filas del encabezado.
  (
    [
      [1, "CÓDIGO"],
      [2, "NOMBRE COMPLETO"],
      [3, "PUESTO"],
      [C_HRS, "HRS"],
    ] as const
  ).forEach(([c, texto]) => {
    combinar(ws, R_INI, c, R_HEAD, c);
    const cell = ws.getCell(R_INI, c);
    cell.value = texto;
    estilo(cell, { size: 9, bold: true, h: "center" });
  });
  dias.forEach((d, i) => {
    const ci = ws.getCell(R_INI, C_DIA1 + i);
    ci.value = iniciales[i];
    estilo(ci, { size: 8, bold: true, h: "center" });
    const cn = ws.getCell(R_HEAD, C_DIA1 + i);
    cn.value = d;
    estilo(cn, { size: 9, bold: true, h: "center" });
  });

  // ── Filas de personal ───────────────────────────────────────────────────────
  const codigosPresentes = new Set<string>();
  let r = R_HEAD + 1;
  filas.forEach((f) => {
    // Alto según cuántas líneas ocupa el puesto o el nombre (texto ajustado).
    const lineas = Math.max(
      2,
      Math.ceil((f.puesto || "").length / 38),
      Math.ceil((f.nombre || "").length / 36),
    );
    ws.getRow(r).height = Math.max(24.6, lineas * 12 + 2);
    const vals: [number, string, boolean][] = [
      [1, f.codigoMarcacion || "", false],
      [2, f.nombre || "", true],
      [3, f.puesto || "", true],
    ];
    vals.forEach(([c, v, wrap]) => {
      const cell = ws.getCell(r, c);
      cell.value = v;
      estilo(cell, { size: 9, wrap });
    });
    dias.forEach((_, i) => {
      const celda = (f.asignaciones[i] ?? "").trim().toUpperCase();
      if (celda) codigosPresentes.add(celda);
      const cell = ws.getCell(r, C_DIA1 + i);
      cell.value = celda || null;
      estilo(cell, { size: 8, h: "center" });
    });
    const hrs = ws.getCell(r, C_HRS);
    hrs.value = totalHorasFila(f.asignaciones);
    estilo(hrs, { size: 9, bold: true, h: "center" });
    r++;
  });

  // ── Tabla de códigos de horario utilizados ───────────────────────────────
  const horariosUsados = Array.from(codigosPresentes)
    .map((c) => getHorario(c))
    .filter((h): h is NonNullable<typeof h> => h !== undefined)
    .sort((a, b) => a.codigo.localeCompare(b.codigo));

  r += 1; // fila en blanco
  if (horariosUsados.length > 0) {
    ws.getRow(r).height = 12;
    combinar(ws, r, 1, r, 5);
    ws.getCell(r, 1).value = "CÓDIGOS DE HORARIO UTILIZADOS EN ESTE PLAN";
    estilo(ws.getCell(r, 1), { size: 8, bold: true, h: "center" });
    r++;
    const filaLeyenda = (a: string, b: string, d: string | number, bold: boolean) => {
      ws.getRow(r).height = 12;
      combinar(ws, r, 2, r, 3);
      combinar(ws, r, 4, r, 5);
      ws.getCell(r, 1).value = a;
      estilo(ws.getCell(r, 1), { size: 8, bold });
      ws.getCell(r, 2).value = b;
      estilo(ws.getCell(r, 2), { size: 8, bold });
      ws.getCell(r, 4).value = d;
      estilo(ws.getCell(r, 4), { size: 8, bold, h: "center" });
      r++;
    };
    filaLeyenda("CÓDIGO", "HORARIO (ENTRADA - SALIDA)", "HORAS", true);
    horariosUsados.forEach((h) => filaLeyenda(h.codigo, `${h.entrada} - ${h.salida}`, h.horas, false));
  }

  // ── Firmas ─────────────────────────────────────────────────────────────────
  r += 2;
  const rFirma = r;
  ws.getRow(rFirma).height = 14;
  const cRevisado = C_DIA1 + Math.floor(dias.length / 2) - 2;
  ws.getCell(rFirma, 1).value = "ELABORADO POR:";
  estilo(ws.getCell(rFirma, 1), { size: 8, bold: true, borde: false });
  ws.getCell(rFirma, cRevisado).value = "REVISADO POR:";
  estilo(ws.getCell(rFirma, cRevisado), { size: 8, bold: true, borde: false });
  // Línea de firma dos filas más abajo.
  const rLinea = rFirma + 2;
  ws.getRow(rLinea).height = 14;
  const linea = (c1: number, c2: number) => {
    for (let c = c1; c <= c2; c++) ws.getCell(rLinea, c).border = { bottom: LINEA };
  };
  linea(1, 2);
  linea(cRevisado, Math.min(cRevisado + 10, C_HRS));

  // ── Configuración de impresión ───────────────────────────────────────────
  // Horizontal, carta, todo en 1 página, márgenes estrechos y centrado.
  const ultimaCol = ws.getColumn(C_HRS).letter;
  ws.pageSetup = {
    // Sin paperSize = tamaño carta (valor por defecto del formato .xlsx).
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 1,
    horizontalCentered: true,
    verticalCentered: false,
    printArea: `A1:${ultimaCol}${rLinea}`,
    margins: { left: 0.25, right: 0.25, top: 0.4, bottom: 0.4, header: 0.2, footer: 0.2 },
  };

  const periodo = `${plan.anio}-${String(plan.mes).padStart(2, "0")}`;
  return { wb, nombre: `Plan_${tipoLabel}_${periodo}.xlsx` };
}

/** Construye y descarga el .xlsx del plan para el tipo indicado. */
export async function exportarPlanExcel(plan: PlanExportable, tipo: TipoPlan) {
  const { wb, nombre } = await construirPlanExcel(plan, tipo);
  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
