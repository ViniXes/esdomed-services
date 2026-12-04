import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import {
  COLECCION_ARCHIVO_DRIVE,
  HOJAS_DRIVE,
  aArchivoDrive,
  csvUrlDrive,
  idArchivoDrive,
  mesCerrado,
  registrosPorMes,
} from "@/lib/productividad/historialDrive";

// Respaldo anual del historial de Drive de la productividad. Vercel Cron lo
// llama el 1 de enero (vercel.json) y guarda el año que terminó: 4 documentos,
// uno por pestaña, igual que scripts/archivar-productividad-drive.mjs. Solo
// Vercel puede llamarla: manda `Authorization: Bearer <CRON_SECRET>`.

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  const secreto = process.env.CRON_SECRET;
  if (!secreto) return NextResponse.json({ error: "Falta CRON_SECRET" }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secreto}`) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const hoySV = new Intl.DateTimeFormat("en-CA", { timeZone: "America/El_Salvador" }).format(new Date());
  const anio = Number(hoySV.slice(0, 4)) - 1;
  const meses = Array.from({ length: 12 }, (_, i) => `${anio}-${String(i + 1).padStart(2, "0")}`).filter((m) => mesCerrado(m, hoySV));

  try {
    const documentos = await Promise.all(
      HOJAS_DRIVE.map(async (hoja) => {
        const respuesta = await fetch(csvUrlDrive(anio, hoja), { cache: "no-store" });
        if (!respuesta.ok) throw new Error(`No se pudo leer la pestaña ${hoja} (HTTP ${respuesta.status})`);
        const libro = XLSX.read(await respuesta.text(), { type: "string", raw: true });
        const filas = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[libro.SheetNames[0]], { header: 1 });
        return aArchivoDrive(anio, hoja, meses, registrosPorMes(filas));
      }),
    );

    const lote = adminDb.batch();
    for (const doc of documentos) {
      lote.set(adminDb.collection(COLECCION_ARCHIVO_DRIVE).doc(idArchivoDrive(anio, doc.hoja)), {
        ...doc,
        archivadoEn: FieldValue.serverTimestamp(),
        archivadoPor: "cron",
      });
    }
    await lote.commit();

    const totales = Object.fromEntries(documentos.map((d) => [d.hoja, d.total]));
    console.log(`Respaldo anual Drive ${anio}:`, totales);
    return NextResponse.json({ anio, meses: meses.length, totales });
  } catch (error) {
    console.error(`No se pudo archivar el historial Drive de ${anio}`, error);
    return NextResponse.json({ error: "No se pudo archivar" }, { status: 502 });
  }
}
