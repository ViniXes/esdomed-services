import { NextRequest, NextResponse } from "next/server";
import * as XLSX from "xlsx";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import {
  COLECCION_ARCHIVO_DRIVE,
  csvUrlDrive,
  esHojaDrive,
  esMes,
  idArchivoDrive,
  registrosArchivadosDelMes,
  registrosPorMes,
  type ArchivoDriveAnio,
} from "@/lib/productividad/historialDrive";

async function getCallerRole(req: NextRequest): Promise<string | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const snap = await adminDb.collection("usuarios").doc(decoded.uid).get();
    return snap.data()?.role ?? null;
  } catch {
    return null;
  }
}

// Historial de carpetas creadas, actualizaciones, consentimientos y emergencias
// digitadas en SIMMOW: se lleva manualmente en Google Sheets (una hoja por año,
// ver src/lib/productividad/historialDrive.ts). Solo se usan fecha y responsable
// (columnas A y C); ningún otro dato de la hoja (nombre de paciente, expediente,
// observaciones) se lee ni se expone. Un mes ya archivado se lee de Firestore y
// no se vuelve a descargar la hoja.

const ROLES_PERMITIDOS = ["esdomed", "asistente_esdomed", "admin"];

export async function GET(req: NextRequest) {
  const rol = await getCallerRole(req);
  if (!rol || !ROLES_PERMITIDOS.includes(rol)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const hoja = searchParams.get("hoja") ?? "";
  const mes = searchParams.get("mes") ?? "";
  if (!esHojaDrive(hoja)) return NextResponse.json({ error: "Hoja invalida" }, { status: 400 });
  if (!esMes(mes)) return NextResponse.json({ error: "Mes invalido" }, { status: 400 });

  try {
    const anio = Number(mes.slice(0, 4));
    const archivado = await adminDb.collection(COLECCION_ARCHIVO_DRIVE).doc(idArchivoDrive(anio, hoja)).get();
    const delArchivo = archivado.exists ? registrosArchivadosDelMes(archivado.data() as ArchivoDriveAnio, mes) : null;
    if (delArchivo) return NextResponse.json({ registros: delArchivo, archivado: true });

    const respuesta = await fetch(csvUrlDrive(anio, hoja), { next: { revalidate: 900 } });
    if (!respuesta.ok) return NextResponse.json({ error: "No se pudo leer la hoja" }, { status: 502 });
    const texto = await respuesta.text();

    const libro = XLSX.read(texto, { type: "string", raw: true });
    const filas = XLSX.utils.sheet_to_json<unknown[]>(libro.Sheets[libro.SheetNames[0]], { header: 1 });
    // Filas sin fecha válida o sin responsable se omiten: no cuentan.
    return NextResponse.json({ registros: registrosPorMes(filas).get(mes) ?? [] });
  } catch {
    return NextResponse.json({ error: "No se pudo leer la hoja" }, { status: 502 });
  }
}
