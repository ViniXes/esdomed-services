import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { rechazoAuth, SIN_CACHE } from "@/lib/integraciones/auth";
import { etiquetaRol } from "@/lib/cuenta";
import type { UserProfile } from "@/types";

// ─────────────────────────────────────────────────────────────────────────────
// API de integración: USUARIOS VIGENTES de services, para que PULSO empareje a
// sus usuarios con los de aquí y les muestre el menú «Services» (pedido del
// usuario, 2026-12-10). Header `x-api-key` (INTEGRACIONES_API_KEY).
//
// GET /api/integraciones/usuarios
// Devuelve solo lo necesario para emparejar y mostrar: uid, nombre, usuario,
// correo, rol (y su etiqueta) y DUI (solo para emparejar en el servidor de
// PULSO). Sin dados de baja ni cuentas compartidas/genéricas de pantalla.
// Lo que cada persona ve dentro de services lo sigue decidiendo services.
// ─────────────────────────────────────────────────────────────────────────────

const ROLES_SIN_PERSONA = new Set(["pantalla_ce", "mensajes_ce", "consulta_externa"]);

export async function GET(req: NextRequest) {
  const rechazo = rechazoAuth(req);
  if (rechazo) return rechazo;
  try {
    const snap = await adminDb.collection("usuarios").get();
    const usuarios = snap.docs
      .map((d) => ({ uid: d.id, ...(d.data() as Partial<UserProfile> & { activo?: boolean }) }))
      .filter((u) => u.activo !== false && !u.generico && u.role && !ROLES_SIN_PERSONA.has(u.role))
      .map((u) => ({
        uid: u.uid,
        nombre: u.nombre ?? "",
        username: u.username ?? "",
        email: u.email ?? "",
        role: u.role,
        rol: etiquetaRol({ role: u.role!, tipoMedico: u.tipoMedico }),
        dui: u.dui ?? "",
      }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
    return NextResponse.json({ ok: true, usuarios }, { headers: SIN_CACHE });
  } catch (e) {
    console.error("[integraciones/usuarios]", e);
    return NextResponse.json({ error: "No se pudo leer los usuarios" }, { status: 500, headers: SIN_CACHE });
  }
}
