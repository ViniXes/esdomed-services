import { NextRequest, NextResponse } from "next/server";
import { gestionaSis } from "@/lib/accesoSis";
import { hoyElSalvador } from "@/lib/sisFormato";
import { validarBaja, validarNombreBaja } from "@/lib/usuariosSisDeshabilitados";
import {
  BajaSisRepetida, bajasDePersona, crearBajaSis, leerBajasSis, quienLlamaSis,
} from "@/lib/usuariosSisDeshabilitadosServidor";

// Usuarios del SIS deshabilitados. Quien gestiona el SIS (admin y asistente
// ESDOMED) reporta las bajas; DIMES solo las consulta.

// Son datos de personas: que nada entre el servidor y el navegador los guarde.
const SIN_CACHE = { headers: { "Cache-Control": "private, no-store" } };

// GET — la tabla completa. Con `?nombre=` devuelve solo las bajas ya
// reportadas de esa persona (el asistente avisa antes de repetir una).
export async function GET(req: NextRequest) {
  const quien = await quienLlamaSis(req);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const nombre = new URL(req.url).searchParams.get("nombre");
  if (nombre !== null) {
    const valido = validarNombreBaja(nombre);
    return NextResponse.json({ bajas: valido.ok ? await bajasDePersona(valido.nombre) : [] }, SIN_CACHE);
  }

  const { bajas, hayMas } = await leerBajasSis();
  return NextResponse.json({ bajas, hayMas, hoy: hoyElSalvador() }, SIN_CACHE);
}

// POST — reportar una baja. Quién la reporta y cuándo los pone el servidor.
export async function POST(req: NextRequest) {
  const quien = await quienLlamaSis(req);
  if (!quien || !gestionaSis(quien.rol)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  let cuerpo: Record<string, unknown>;
  try {
    cuerpo = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const valida = validarBaja(cuerpo, hoyElSalvador());
  if (!valida.ok) return NextResponse.json({ error: valida.error, paso: valida.paso }, { status: 400 });

  try {
    const id = await crearBajaSis(valida.datos, quien);
    return NextResponse.json({ ok: true, id, baja: valida.datos });
  } catch (error) {
    if (error instanceof BajaSisRepetida) {
      return NextResponse.json({ error: "Esa baja ya está reportada con la misma fecha de baja del SIS." }, { status: 409 });
    }
    console.error("No se pudo guardar la baja de SIS", error);
    return NextResponse.json({ error: "No se pudo guardar la baja. Intenta de nuevo." }, { status: 500 });
  }
}
