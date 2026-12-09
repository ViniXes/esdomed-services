import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { tieneHorarioPropio } from "@/lib/accesoHorarios";
import {
  leerAnios,
  leerPeriodos,
  planPropio,
  vacacionesPropias,
  type PlanDelMes,
  type RespuestaMiHorario,
} from "@/lib/esdomed/miHorario";
import type { ProgramacionVacaciones } from "@/types";

// El horario de quien pregunta, y de nadie más: su fila de los planes pedidos y
// sus vacaciones programadas. La persona sale del token y su código de marcación
// de su perfil; la dirección no admite pedir el de otra.
//   GET /api/esdomed/mi-horario?periodos=2026-12,2027-01&vacaciones=2027

const SIN_CACHE = { "Cache-Control": "private, no-store" };

export async function GET(req: NextRequest) {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  let uid: string;
  try {
    uid = (await adminAuth.verifyIdToken(token)).uid;
  } catch {
    return NextResponse.json({ error: "Sesión inválida" }, { status: 401 });
  }

  const periodos = leerPeriodos(req.nextUrl.searchParams.get("periodos"));
  const anios = leerAnios(req.nextUrl.searchParams.get("vacaciones"));
  if (!periodos || !anios || periodos.length + anios.length === 0) {
    return NextResponse.json({ error: "Indica los meses (YYYY-MM) o los años de vacaciones" }, { status: 400 });
  }

  try {
    const perfil = (await adminDb.collection("usuarios").doc(uid).get()).data();
    if (!perfil || perfil.activo === false || !tieneHorarioPropio(perfil.role)) {
      return NextResponse.json({ error: "No autorizado" }, { status: 403 });
    }
    const persona = { uid, codigoMarcacion: perfil.codigoMarcacion as string | undefined };

    const [planes, programas] = await Promise.all([
      Promise.all(periodos.map((p) => adminDb.collection("planes_trabajo").doc(p).get())),
      Promise.all(anios.map((a) => adminDb.collection("vacaciones_programadas").doc(String(a)).get())),
    ]);
    const respuesta: RespuestaMiHorario = {
      planes: Object.fromEntries(
        planes.map((s, i) => [periodos[i], s.exists ? planPropio(s.data() as PlanDelMes, persona) : null]),
      ),
      vacaciones: Object.fromEntries(
        programas.map((s, i) => [
          String(anios[i]),
          vacacionesPropias((s.data() as ProgramacionVacaciones | undefined)?.asignaciones, persona),
        ]),
      ),
    };
    return NextResponse.json(respuesta, { headers: SIN_CACHE });
  } catch (error) {
    console.error("No se pudo leer el horario propio", error);
    return NextResponse.json({ error: "No se pudo leer el horario" }, { status: 500 });
  }
}
