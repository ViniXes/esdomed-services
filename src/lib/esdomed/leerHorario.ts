import { doc, getDoc } from "@/lib/firestoreMeter";
import { auth, db } from "@/lib/firebase";
import type { VacacionProgramada } from "@/types";
import { gestionaHorarios } from "@/lib/accesoHorarios";
import type { PlanDelMes, RespuestaMiHorario } from "@/lib/esdomed/miHorario";

// Única puerta del navegador a los planes de trabajo para pantallas que abre
// todo el personal (Inicio, Mi horario, trámites, marcaciones). El admin los lee
// enteros de Firestore; los demás reciben de la API solo su fila, y las reglas
// les niegan el documento. Regla para código nuevo: no leer `planes_trabajo` ni
// `vacaciones_programadas` con getDoc fuera de las pantallas de admin.

async function pedirMiHorario(consulta: string): Promise<RespuestaMiHorario> {
  const token = await auth.currentUser?.getIdToken();
  if (!token) throw new Error("Sesión no iniciada.");
  const res = await fetch(`/api/esdomed/mi-horario?${consulta}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    const datos = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(datos?.error ?? "No se pudo leer el horario.");
  }
  return (await res.json()) as RespuestaMiHorario;
}

/**
 * Planes de esos meses (null = ese mes no tiene plan). Para quien no es admin
 * traen una sola fila, la suya, o ninguna si no está en el plan.
 */
export async function leerPlanes(
  periodos: string[],
  rol: string | null | undefined,
): Promise<Record<string, PlanDelMes | null>> {
  const unicos = [...new Set(periodos)];
  if (unicos.length === 0) return {};
  if (!gestionaHorarios(rol)) return (await pedirMiHorario(`periodos=${unicos.join(",")}`)).planes;
  const snaps = await Promise.all(unicos.map((p) => getDoc(doc(db, "planes_trabajo", p))));
  return Object.fromEntries(snaps.map((s, i) => [unicos[i], s.exists() ? (s.data() as PlanDelMes) : null]));
}

/** Vacaciones programadas de quien está en sesión, por año (también para el admin: solo las suyas). */
export async function leerMisVacaciones(anios: number[]): Promise<{ anio: number; asignaciones: VacacionProgramada[] }[]> {
  const { vacaciones } = await pedirMiHorario(`vacaciones=${anios.join(",")}`);
  return anios.map((anio) => ({ anio, asignaciones: vacaciones[String(anio)] ?? [] }));
}
