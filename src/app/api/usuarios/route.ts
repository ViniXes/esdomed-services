import { NextRequest, NextResponse } from "next/server";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { serviciosPorTipoMedico } from "@/lib/cuidadosCriticos";
import { normalizarUsername, usernameValido } from "@/lib/username";
import { esEstacionCE } from "@/lib/consultaExterna/especialidades";
import { esAreaDeCuenta } from "@/lib/consultaExterna/trabajoSocial";
import type { TipoMedicoCuidadosCriticos, UserRole } from "@/types";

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

function esTipoMedicoValido(value: unknown): value is TipoMedicoCuidadosCriticos {
  return value === "uci" || value === "ucin" || value === "uci_ucin" || value === "jefe_uci_ucin";
}

// Roles del personal ESDOMED que llevan código de marcación y puesto en el plan.
function esPersonalEsdomed(role: UserRole) {
  return role === "esdomed" || role === "asistente_esdomed";
}

// Quién puede tener código de marcación / puesto: el personal ESDOMED y también
// un admin que además sea personal de ESDOMED (para que aparezca en el plan).
function puedeTenerCodigoPlan(role: UserRole) {
  return esPersonalEsdomed(role) || role === "admin";
}

// Roles colegiados que llevan número de junta (JVPM): médicos, psicología y
// trabajo social (también están colegiados y firman/sellan documentos).
function puedeTenerJvpm(role: UserRole) {
  return role === "medico" || role === "psicologia" || role === "trabajo_social" || role === "trabajo_social_ce";
}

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

function isSuperAdmin(role: string | null) {
  return role === "admin";
}

// GET — listar usuarios. Requiere `?role=` para acotar la lectura a ese rol
// (sin `orderBy` server-side, para no exigir un índice compuesto nuevo; se
// ordena en cliente). Sin `role` (o `role=todos`) mantiene el comportamiento
// anterior de traer la colección completa — sigue disponible, pero el front
// ya no lo dispara por defecto al abrir la página.
type UsuarioCorreccion = { uid: string; nombre?: string; role?: UserRole; codigoMarcacion?: string; puesto?: string };

// Corrección puntual (2026-12-09): personal ESDOMED con el cargo
// AUXILIAR ADMINISTRATIVO II, buscado por nombre completo (sin tildes ni
// mayúsculas). Solo se aplica si el nombre coincide con exactamente una cuenta.
const CARGOS_POR_NOMBRE: { nombre: string; cargo: string }[] = [
  { nombre: "Paola Alejandra Coreas Flores", cargo: "AUXILIAR ADMINISTRATIVO II" },
  { nombre: "Kathya Andrea de Orellana Martínez", cargo: "AUXILIAR ADMINISTRATIVO II" },
];

async function aplicarCargosPorNombre(usuarios: UsuarioCorreccion[]) {
  const norm = (t: string) =>
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toLowerCase();
  for (const { nombre, cargo } of CARGOS_POR_NOMBRE) {
    const candidatos = usuarios.filter((u) => norm(u.nombre ?? "") === norm(nombre));
    if (candidatos.length !== 1 || (candidatos[0].puesto ?? "").trim() === cargo) continue;
    try {
      await adminDb.collection("usuarios").doc(candidatos[0].uid).update({ puesto: cargo });
      candidatos[0].puesto = cargo;
    } catch { /* si falla, la lista sale igual */ }
  }
}

async function aplicarCodigoMauricio(usuarios: UsuarioCorreccion[]) {
  const CODIGO = "T-044";
  if (usuarios.some((u) => (u.codigoMarcacion ?? "").trim().toUpperCase() === CODIGO)) return;
  // Esli Mauricio Tobar: se busca que el nombre tenga «Mauricio» y «Tobar»
  // (sin tildes ni mayúsculas), por si Esli va escrito distinto o hay otro apellido.
  const palabras = (t: string) =>
    t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  const candidatos = usuarios.filter((u) => {
    const p = new Set(palabras(u.nombre ?? ""));
    return ["mauricio", "tobar"].every((w) => p.has(w));
  });
  if (candidatos.length !== 1) return;
  try {
    await adminDb.collection("usuarios").doc(candidatos[0].uid).update({ codigoMarcacion: CODIGO });
    candidatos[0].codigoMarcacion = CODIGO;
  } catch { /* si falla, la lista sale igual */ }
}

export async function GET(req: NextRequest) {
  const callerRole = await getCallerRole(req);
  if (!isSuperAdmin(callerRole)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { searchParams } = new URL(req.url);
  const filtroRol = searchParams.get("role");

  const snap =
    filtroRol && filtroRol !== "todos" && VALID_ROLES.has(filtroRol as UserRole)
      ? await adminDb.collection("usuarios").where("role", "==", filtroRol).get()
      : await adminDb.collection("usuarios").orderBy("nombre").get();

  const usuarios = snap.docs.map((d) => ({ uid: d.id, ...d.data() } as { uid: string; nombre?: string; segundoFactor?: boolean }));

  // Corrección puntual pedida por el usuario (2026-12-09): Mauricio, del
  // personal ESDOMED, lleva el código de marcación T-044. Se aplica una sola vez
  // y solo si hay exactamente un Mauricio que puede tener código y aún no lo
  // tiene; si no, no toca nada.
  await aplicarCodigoMauricio(usuarios as unknown as UsuarioCorreccion[]);
  await aplicarCargosPorNombre(usuarios as unknown as UsuarioCorreccion[]);

  // ¿Tiene activa la verificación en 2 pasos? Vive en Auth, no en el
  // documento: se consulta de a 100 cuentas (límite de getUsers).
  const conFactor = new Set<string>();
  for (let i = 0; i < usuarios.length; i += 100) {
    try {
      const { users } = await adminAuth.getUsers(usuarios.slice(i, i + 100).map((u) => ({ uid: u.uid })));
      for (const u of users) if ((u.multiFactor?.enrolledFactors.length ?? 0) > 0) conFactor.add(u.uid);
    } catch { /* sin el dato, la lista sale igual */ }
  }
  for (const u of usuarios) u.segundoFactor = conFactor.has(u.uid);
  if (filtroRol && filtroRol !== "todos") {
    usuarios.sort((a, b) => String(a.nombre ?? "").localeCompare(String(b.nombre ?? "")));
  }
  return NextResponse.json(usuarios);
}

// POST — crear usuario
export async function POST(req: NextRequest) {
  const role = await getCallerRole(req);
  if (!isSuperAdmin(role)) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { nombre, email, password, userRole, servicios, jvpm, tipoMedico, apoyaComiteLesiones, codigoMarcacion, puesto, estacionCE, areaTSCE, supervisaTSCE, username: usernameRaw } = await req.json();

  if (!nombre || !email || !password || !userRole) {
    return NextResponse.json({ error: "Faltan campos requeridos" }, { status: 400 });
  }
  if (!VALID_ROLES.has(userRole as UserRole)) {
    return NextResponse.json({ error: "Rol invalido" }, { status: 400 });
  }
  // La cuenta de estación de Consulta Externa no sirve sin su estación.
  if (userRole === "consulta_externa" && !esEstacionCE(estacionCE)) {
    return NextResponse.json({ error: "Elija la estación de Consulta Externa" }, { status: 400 });
  }
  if (userRole === "trabajo_social_ce" && !esAreaDeCuenta(areaTSCE)) {
    return NextResponse.json({ error: "Elija el área de la trabajadora social" }, { status: 400 });
  }

  // Username opcional (alias de login). Si viene, se valida formato y unicidad.
  const username = normalizarUsername(usernameRaw);
  if (username) {
    if (!usernameValido(username)) {
      return NextResponse.json({ error: "Username invalido (3-30 caracteres: letras, numeros, . _ -)" }, { status: 400 });
    }
    const dup = await adminDb.collection("usuarios").where("username", "==", username).limit(1).get();
    if (!dup.empty) {
      return NextResponse.json({ error: `El username "${username}" ya esta en uso`, code: "username-taken" }, { status: 409 });
    }
  }

  // Si el correo ya está registrado, Firebase Auth lanza auth/email-already-exists.
  // Lo devolvemos como 409 con un código que el cliente usa para abrir el modal.
  let userRecord;
  try {
    // emailVerified: el admin responde por el correo (muchos son internos,
    // @*.local); Firebase exige un correo verificado para activar la
    // verificación en 2 pasos (TOTP).
    userRecord = await adminAuth.createUser({ email, password, displayName: nombre, emailVerified: true });
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "auth/email-already-exists") {
      return NextResponse.json(
        { error: `Ya existe un usuario con el correo ${email}`, code: "email-already-exists" },
        { status: 409 },
      );
    }
    if (code === "auth/invalid-email") {
      return NextResponse.json({ error: "El correo electronico no es valido" }, { status: 400 });
    }
    if (code === "auth/invalid-password") {
      return NextResponse.json({ error: "La contrasena debe tener al menos 6 caracteres" }, { status: 400 });
    }
    throw err;
  }

  const tipoMedicoValido: TipoMedicoCuidadosCriticos | undefined =
    userRole === "medico" && esTipoMedicoValido(tipoMedico)
      ? tipoMedico
      : undefined;
  const serviciosArr: string[] = tipoMedicoValido
    ? serviciosPorTipoMedico(tipoMedicoValido)
    : Array.isArray(servicios) ? servicios.map(String) : [];

  const conCodigoPlan = puedeTenerCodigoPlan(userRole as UserRole);

  await adminDb.collection("usuarios").doc(userRecord.uid).set({
    nombre,
    email,
    ...(username ? { username } : {}),
    role: userRole,
    servicios: serviciosArr,
    servicio: serviciosArr[0] ?? "",
    ...(tipoMedicoValido ? { tipoMedico: tipoMedicoValido } : {}),
    // Apoyo al Comité de Lesiones: marca por persona, solo para médicos.
    ...(userRole === "medico" && apoyaComiteLesiones === true ? { apoyaComiteLesiones: true } : {}),
    ...(puedeTenerJvpm(userRole as UserRole) && jvpm ? { jvpm } : {}),
    ...(conCodigoPlan && codigoMarcacion ? { codigoMarcacion: String(codigoMarcacion).trim() } : {}),
    ...(conCodigoPlan && puesto ? { puesto: String(puesto).trim() } : {}),
    // Cuenta compartida por las enfermeras de la estación.
    ...(userRole === "consulta_externa" ? { estacionCE, generico: true } : {}),
    // Trabajo Social de Consulta Externa, y la jefatura que lo consulta.
    ...(userRole === "trabajo_social_ce" ? { areaTSCE } : {}),
    ...(userRole === "trabajo_social" && supervisaTSCE === true ? { supervisaTSCE: true } : {}),
    createdAt: FieldValue.serverTimestamp(),
  });

  return NextResponse.json({ uid: userRecord.uid });
}
