import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { rechazoAuth, SIN_CACHE } from "@/lib/integraciones/auth";
import { menuParaPulso } from "@/lib/integraciones/menuPulso";
import type { UserProfile } from "@/types";

// ─────────────────────────────────────────────────────────────────────────────
// API de integración: el MENÚ de services de una persona, para que PULSO lo
// pinte en su menú lateral y abra cada pantalla sin el menú de services
// (pedido del usuario, 2026-12-10). Header `x-api-key`.
// GET /api/integraciones/menu?uid=<uid de services>
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const rechazo = rechazoAuth(req);
  if (rechazo) return rechazo;
  const uid = (req.nextUrl.searchParams.get("uid") || "").trim();
  if (!/^[\w-]{6,128}$/.test(uid)) {
    return NextResponse.json({ ok: false, error: "uid inválido" }, { status: 400, headers: SIN_CACHE });
  }
  try {
    const snap = await adminDb.collection("usuarios").doc(uid).get();
    const data = snap.data() as (Partial<UserProfile> & { activo?: boolean }) | undefined;
    if (!snap.exists || !data?.role || data.activo === false) {
      return NextResponse.json({ ok: false, error: "Usuario no encontrado o de baja" }, { status: 404, headers: SIN_CACHE });
    }
    const perfil = { ...data, uid } as UserProfile;
    return NextResponse.json({ ok: true, rol: perfil.role, menu: menuParaPulso(perfil) }, { headers: SIN_CACHE });
  } catch {
    return NextResponse.json({ ok: false, error: "No se pudo armar el menú" }, { status: 500, headers: SIN_CACHE });
  }
}
