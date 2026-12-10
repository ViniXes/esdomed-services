import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { serviciosPorTipoMedico } from "@/lib/cuidadosCriticos";
import { normalizarUsername, usernameValido } from "@/lib/username";
import { esTipoBaja } from "@/lib/bajaUsuarios";
import { COL_CONTACTOS_EMERGENCIA } from "@/lib/contactosEmergencia";
import { esEstacionCE } from "@/lib/consultaExterna/especialidades";
import { esAreaDeCuenta } from "@/lib/consultaExterna/trabajoSocial";
import type { TipoMedicoCuidadosCriticos, UserRole } from "@/types";

const DEFAULT_TEST_PASSWORD = "123456";
const VALID_ROLES = new Set<UserRole>([
  "medico",
  "medico_licenciado_dimes",
  "esdomed",
  "asistente_esdomed",
  "trabajo_social",
  "psicologia",
  "comite_lesiones",
  "admin",
  "enfermeria",
  "rrhh",
  "transporte",
  "motorista",
  "isbm_tecnico",
  "isbm_supervisor",
  "isbm_jefe",
  "consulta_externa",
  "agenda_ce",
  "pantalla_ce",
  "mensajes_ce",
  "trabajo_social_ce",
]);

function esPersonalEsdomed(role: string | undefined) {
  return role === "esdomed" || role === "asistente_esdomed";
}

// El personal ESDOMED y un admin que además sea personal de ESDOMED pueden tener
// código de marcación / puesto (para aparecer en el plan de horarios).
function puedeTenerCodigoPlan(role: string | undefined) {
  return esPersonalEsdomed(role) || role === "admin";
}

// Roles colegiados con número de junta (JVPM): médicos, psicología y trabajo social.
function puedeTenerJvpm(role: string | undefined) {
  return role === "medico" || role === "psicologia" || role === "trabajo_social" || role === "trabajo_social_ce";
}

function esTipoMedicoValido(value: unknown): value is TipoMedicoCuidadosCriticos {
  return value === "uci" || value === "ucin" || value === "uci_ucin" || value === "jefe_uci_ucin";
}

async function getCaller(req: NextRequest): Promise<{ uid: string; role: string; nombre: string } | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const snap = await adminDb.collection("usuarios").doc(decoded.uid).get();
    const role = snap.data()?.role;
    const nombre = String(snap.data()?.nombre ?? "").trim();
    return typeof role === "string" ? { uid: decoded.uid, role, nombre } : null;
  } catch {
    return null;
  }
}

function isSuperAdmin(caller: { role: string } | null) {
  return caller?.role === "admin";
}

// PATCH - actualizar usuario o restablecer clave. Solo Administrador Superusuario.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ uid: string }> }) {
  const caller = await getCaller(req);
  if (!isSuperAdmin(caller)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { uid } = await params;
  const body = await req.json();

  // Reiniciar la verificación en 2 pasos (celular perdido o cambiado): quita
  // los factores en Auth y deja constancia de quién lo hizo. La persona vuelve
  // a entrar solo con contraseña y la activa de nuevo desde Mi perfil.
  if (body.reiniciar2fa === true) {
    await adminAuth.updateUser(uid, { multiFactor: { enrolledFactors: null } });
    await adminDb.collection("usuarios").doc(uid).update({
      segundoFactorReiniciado: {
        porId: caller!.uid,
        porNombre: caller!.nombre,
        en: FieldValue.serverTimestamp(),
      },
    });
    return NextResponse.json({ ok: true });
  }

  if (body.resetPassword === true) {
    await adminAuth.updateUser(uid, { password: DEFAULT_TEST_PASSWORD });
    return NextResponse.json({ ok: true });
  }

  // Dar de baja: deshabilita la cuenta en Auth (bloquea el ingreso y expira las
  // sesiones abiertas) y marca el perfil. NO borra el documento ni su historial
  // — a diferencia de DELETE, que hace desaparecer a la persona de cualquier
  // plan de trabajo que se vuelva a guardar. Ver UserProfile.baja en src/types.
  if (body.baja === true) {
    if (caller?.uid === uid) {
      return NextResponse.json({ error: "No puedes darte de baja a ti mismo" }, { status: 400 });
    }
    const fecha = String(body.fechaBaja ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return NextResponse.json({ error: "La fecha de baja es requerida" }, { status: 400 });
    }
    const motivo = String(body.motivoBaja ?? "").trim().slice(0, 300);
    // Tipo de baja: "fallecimiento" muestra a la persona "En memoria" en
    // Personal de trabajo. Si no viene uno válido, queda como "otro".
    const tipo = esTipoBaja(body.tipoBaja) ? body.tipoBaja : "otro";
    await adminAuth.updateUser(uid, { disabled: true });
    await adminAuth.revokeRefreshTokens(uid);
    await adminDb.collection("usuarios").doc(uid).update({
      activo: false,
      baja: {
        fecha,
        tipo,
        ...(motivo ? { motivo } : {}),
        registradaPorId: caller!.uid,
        registradaPorNombre: caller!.nombre,
        registradaEn: FieldValue.serverTimestamp(),
      },
    });
    return NextResponse.json({ ok: true });
  }

  // Reactivar: revierte la baja (vuelve a habilitar la cuenta y a aparecer en
  // los listados de personal vigente).
  if (body.reactivar === true) {
    await adminAuth.updateUser(uid, { disabled: false });
    await adminDb.collection("usuarios").doc(uid).update({
      activo: true,
      baja: FieldValue.delete(),
    });
    return NextResponse.json({ ok: true });
  }

  const update: Record<string, unknown> = {};
  const authUpdate: { email?: string; displayName?: string; emailVerified?: boolean } = {};

  if ("nombre" in body) {
    const nombre = String(body.nombre ?? "").trim();
    if (!nombre) return NextResponse.json({ error: "El nombre es requerido" }, { status: 400 });
    update.nombre = nombre;
    authUpdate.displayName = nombre;
  }

  if ("email" in body) {
    const email = String(body.email ?? "").trim().toLowerCase();
    if (!email) return NextResponse.json({ error: "El correo es requerido" }, { status: 400 });
    update.email = email;
    authUpdate.email = email;
    // El admin responde por el correo; sin esto se perdería la posibilidad de
    // activar la verificación en 2 pasos (TOTP exige correo verificado).
    authUpdate.emailVerified = true;
  }

  if ("username" in body) {
    const username = normalizarUsername(body.username);
    if (username) {
      if (!usernameValido(username)) {
        return NextResponse.json({ error: "Username invalido (3-30 caracteres: letras, numeros, . _ -)" }, { status: 400 });
      }
      const dup = await adminDb.collection("usuarios").where("username", "==", username).limit(1).get();
      if (dup.docs.some((d) => d.id !== uid)) {
        return NextResponse.json({ error: `El username "${username}" ya esta en uso`, code: "username-taken" }, { status: 409 });
      }
      update.username = username;
    } else {
      update.username = FieldValue.delete();
    }
  }

  let nextRole: UserRole | undefined;
  if ("userRole" in body) {
    const userRole = body.userRole as UserRole;
    if (!VALID_ROLES.has(userRole)) return NextResponse.json({ error: "Rol invalido" }, { status: 400 });
    nextRole = userRole;
    update.role = userRole;
  }

  const targetSnap = await adminDb.collection("usuarios").doc(uid).get();
  const targetData = targetSnap.data();
  const targetRole = nextRole ?? targetData?.role;
  let targetTipoMedico: TipoMedicoCuidadosCriticos | undefined =
    esTipoMedicoValido(targetData?.tipoMedico)
      ? targetData.tipoMedico
      : undefined;

  if ("tipoMedico" in body) {
    targetTipoMedico =
      targetRole === "medico" && esTipoMedicoValido(body.tipoMedico)
        ? body.tipoMedico
        : undefined;
  }
  update.tipoMedico = targetRole === "medico" && targetTipoMedico
    ? targetTipoMedico
    : FieldValue.delete();

  if ("servicios" in body || nextRole || "tipoMedico" in body) {
    const servicios = targetRole !== "medico"
      ? []
      : targetTipoMedico
        ? serviciosPorTipoMedico(targetTipoMedico)
        : Array.isArray(body.servicios) ? body.servicios.map(String) : [];
    update.servicios = servicios;
    update.servicio = servicios[0] ?? "";
  }

  if ("jvpm" in body || nextRole) {
    const jvpm = String(body.jvpm ?? "").trim();
    update.jvpm = puedeTenerJvpm(targetRole) && jvpm ? jvpm : FieldValue.delete();
  }

  // Apoyo al Comité de Lesiones: marca por persona, solo para médicos. Si el
  // usuario deja de ser médico, la marca se borra aunque no venga en el cuerpo.
  if ("apoyaComiteLesiones" in body || (nextRole && nextRole !== "medico")) {
    update.apoyaComiteLesiones = targetRole === "medico" && body.apoyaComiteLesiones === true
      ? true
      : FieldValue.delete();
  }

  if ("codigoMarcacion" in body || nextRole) {
    const codigo = String(body.codigoMarcacion ?? "").trim();
    update.codigoMarcacion = puedeTenerCodigoPlan(targetRole) && codigo ? codigo : FieldValue.delete();
  }

  if ("puesto" in body || nextRole) {
    const puesto = String(body.puesto ?? "").trim();
    update.puesto = puedeTenerCodigoPlan(targetRole) && puesto ? puesto : FieldValue.delete();
  }

  // Estación de Consulta Externa: obligatoria para ese rol; se borra si deja de serlo.
  if ("estacionCE" in body || nextRole) {
    if (targetRole === "consulta_externa") {
      const estacion = "estacionCE" in body ? body.estacionCE : targetData?.estacionCE;
      if (!esEstacionCE(estacion)) {
        return NextResponse.json({ error: "Elija la estación de Consulta Externa" }, { status: 400 });
      }
      update.estacionCE = estacion;
      update.generico = true;
    } else if (targetData?.estacionCE) {
      update.estacionCE = FieldValue.delete();
    }
  }

  // Área de la trabajadora social de Consulta Externa: obligatoria para ese rol.
  if ("areaTSCE" in body || nextRole) {
    if (targetRole === "trabajo_social_ce") {
      const area = "areaTSCE" in body ? body.areaTSCE : targetData?.areaTSCE;
      if (!esAreaDeCuenta(area)) {
        return NextResponse.json({ error: "Elija el área de la trabajadora social" }, { status: 400 });
      }
      update.areaTSCE = area;
    } else if (targetData?.areaTSCE) {
      update.areaTSCE = FieldValue.delete();
    }
  }

  // Consulta de Trabajo Social de Consulta Externa: marca por persona, solo para
  // trabajo_social. Si deja de serlo, se borra aunque no venga en el cuerpo.
  if ("supervisaTSCE" in body || (nextRole && nextRole !== "trabajo_social")) {
    update.supervisaTSCE = targetRole === "trabajo_social" && body.supervisaTSCE === true
      ? true
      : FieldValue.delete();
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "Sin campos validos" }, { status: 400 });
  }

  if (Object.keys(authUpdate).length > 0) {
    await adminAuth.updateUser(uid, authUpdate);
  }

  await adminDb.collection("usuarios").doc(uid).update(update);
  return NextResponse.json({ ok: true });
}

// DELETE - eliminar usuario. Solo Administrador Superusuario.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ uid: string }> }) {
  const caller = await getCaller(req);
  if (!isSuperAdmin(caller)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { uid } = await params;
  if (caller?.uid === uid) {
    return NextResponse.json({ error: "No puedes eliminar tu propio usuario" }, { status: 400 });
  }

  await adminAuth.deleteUser(uid);
  await adminDb.collection("usuarios").doc(uid).delete();
  // Datos de sus familiares: no se quedan sin dueño.
  await adminDb.collection(COL_CONTACTOS_EMERGENCIA).doc(uid).delete();

  return NextResponse.json({ ok: true });
}
