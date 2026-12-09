import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { adminAuth, adminDb } from "@/lib/firebase-admin";
import { duiValido, normalizarDui } from "@/lib/dui";
import { SERVICIOS_HOSPITALARIOS } from "@/lib/servicios";
import {
  CARGOS_USUARIO_SIS,
  ESPECIALIDADES_SIS,
  SERVICIOS_EXTRA_SIS,
  type CargoUsuarioSis,
  TIPOS_DOCUMENTO_SIS,
  type TipoDocumentoSis,
  normalizarNombrePersona,
  JEFATURAS_AUTORIZADORAS_SIS,
} from "@/lib/solicitudesUsuarioSis";
import { COLECCION_SOLICITUDES_SIS, pendientesParaRol, veReposicionesSis } from "@/lib/solicitudesSisResumen";
import { comprobarResumenSis, leerResumenSis, publicarResumenSis } from "@/lib/solicitudesSisResumenServidor";

const SOLICITUDES = COLECCION_SOLICITUDES_SIS;

const cargosValidos = new Set<string>(CARGOS_USUARIO_SIS.map((cargo) => cargo.value));
const especialidadesValidas = new Set<string>(ESPECIALIDADES_SIS);
const serviciosExtraValidos = new Set<string>(SERVICIOS_EXTRA_SIS);
const tiposDocumentoValidos = new Set<string>(TIPOS_DOCUMENTO_SIS.map((tipo) => tipo.value));
const jefaturasAutorizadorasValidas = new Set<string>(JEFATURAS_AUTORIZADORAS_SIS);

function texto(value: unknown, max = 180) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function fechaIso(value: unknown) {
  return (value as { toDate?: () => Date } | undefined)?.toDate?.().toISOString() ?? null;
}

// El formulario público debe obedecer el mismo catálogo vivo que usa ESDOMED.
// Si aún no existe una configuración guardada, se conserva el catálogo base
// del sistema como respaldo.
async function obtenerServiciosHabilitados() {
  const config = await adminDb.collection("configuracion").doc("servicios").get();
  const lista = config.data()?.lista;
  if (Array.isArray(lista)) {
    const servicios = lista
      .map((item) => texto((item as { nombre?: unknown })?.nombre, 160))
      .filter(Boolean);
    if (servicios.length > 0) return new Set(servicios);
  }
  return new Set<string>(SERVICIOS_HOSPITALARIOS);
}

async function obtenerRolLector(req: NextRequest): Promise<"admin" | "medico_licenciado_dimes" | "asistente_esdomed" | null> {
  const token = req.headers.get("Authorization")?.replace("Bearer ", "");
  if (!token) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const role = (await adminDb.collection("usuarios").doc(decoded.uid).get()).data()?.role;
    return role === "admin" || role === "medico_licenciado_dimes" || role === "asistente_esdomed" ? role : null;
  } catch {
    return null;
  }
}

// POST público: una solicitud SIS no crea un usuario en ESDOMED ni da acceso a
// información clínica. La cuenta se crea de forma externa en SIS y un admin la
// marca como completada desde la bandeja privada.
export async function POST(req: NextRequest) {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 });
  }

  const nombre = normalizarNombrePersona(texto(body.nombre, 120));
  const tipoDocumento = texto(body.tipoDocumento ?? "dui", 30) as TipoDocumentoSis;
  const numeroDocumentoCrudo = texto(body.numeroDocumento ?? body.dui, 40).toUpperCase();
  const numeroDocumento = tipoDocumento === "dui" ? normalizarDui(numeroDocumentoCrudo) : numeroDocumentoCrudo;
  const correo = texto(body.correo, 120).toLowerCase();
  const telefono = String(body.telefono ?? "").replace(/\D/g, "").slice(0, 8);
  const cargo = texto(body.cargo, 40) as CargoUsuarioSis;
  const esMedicoInterno = cargo === "medico_interno";
  const numeroJunta = texto(body.numeroJunta, 50).toUpperCase();
  const especialidad = texto(body.especialidad, 100);
  const esResidente = body.esResidente === "si" ? "si" : body.esResidente === "no" ? "no" : "";
  const yaTuvoUsuario = body.yaTuvoUsuario === "si" ? "si" : body.yaTuvoUsuario === "no" ? "no" : "";
  const servicio = texto(body.servicio, 160);
  const autorizadoPor = texto(body.autorizadoPor, 120);

  const partesNombre = nombre.split(/[\s'-]+/u).filter(Boolean);
  if (nombre.length < 5 || partesNombre.length < 2) {
    return NextResponse.json({ error: "Escribe el nombre completo tal como aparece en el DUI o documento." }, { status: 400 });
  }
  if (!tiposDocumentoValidos.has(tipoDocumento)) return NextResponse.json({ error: "Selecciona el tipo de documento." }, { status: 400 });
  if (tipoDocumento === "dui" && !duiValido(numeroDocumento)) return NextResponse.json({ error: "El DUI debe tener 9 dígitos (formato 00000000-0)." }, { status: 400 });
  if (tipoDocumento !== "dui" && !/^[A-Z0-9][A-Z0-9 ./-]{1,39}$/.test(numeroDocumento)) {
    return NextResponse.json({ error: "Escribe un número de documento válido." }, { status: 400 });
  }
  if (!/^\S+@\S+\.\S+$/.test(correo)) return NextResponse.json({ error: "Escribe un correo electrónico válido." }, { status: 400 });
  if (!/^\d{8}$/.test(telefono)) return NextResponse.json({ error: "El teléfono debe tener 8 dígitos." }, { status: 400 });
  if (!cargosValidos.has(cargo)) return NextResponse.json({ error: "Selecciona el cargo o función." }, { status: 400 });
  if (especialidad && !especialidadesValidas.has(especialidad)) return NextResponse.json({ error: "Selecciona una especialidad válida." }, { status: 400 });
  if (!esResidente || !yaTuvoUsuario) return NextResponse.json({ error: "Completa las preguntas de usuario previo y residencia." }, { status: 400 });
  // Sin servicio solo si quien llena marcó que el suyo no está en la lista
  // (Radiología y otros que no existen en el SIS).
  const servicioNoListado = body.servicioNoListado === true;
  if (!servicio && !servicioNoListado) return NextResponse.json({ error: "Indica el servicio al que será asignado." }, { status: 400 });
  if (servicio && !serviciosExtraValidos.has(servicio) && !(await obtenerServiciosHabilitados()).has(servicio)) {
    return NextResponse.json({ error: "Selecciona uno de los servicios habilitados en ESDOMED." }, { status: 400 });
  }
  if (!jefaturasAutorizadorasValidas.has(autorizadoPor)) {
    return NextResponse.json({ error: "Selecciona una jefatura autorizadora de la lista." }, { status: 400 });
  }

  // Evita que la misma persona deje varias solicitudes abiertas. La consulta es
  // por un único campo para no depender de un índice compuesto.
  const [porDocumento, porDuiLegacy] = await Promise.all([
    adminDb.collection(SOLICITUDES).where("numeroDocumento", "==", numeroDocumento).limit(5).get(),
    tipoDocumento === "dui"
      ? adminDb.collection(SOLICITUDES).where("dui", "==", numeroDocumento).limit(5).get()
      : Promise.resolve(null),
  ]);
  const anteriores = [...porDocumento.docs, ...(porDuiLegacy?.docs ?? [])];
  if (anteriores.some((doc) => ["pendiente", "en_proceso"].includes(String(doc.data().estado)))) {
    return NextResponse.json({ error: "Ya existe una solicitud SIS en trámite con este documento." }, { status: 409 });
  }

  await adminDb.collection(SOLICITUDES).add({
    institucion: "Hospital Nacional El Salvador",
    nombre,
    tipoDocumento,
    numeroDocumento,
    dui: tipoDocumento === "dui" ? numeroDocumento : null,
    correo,
    telefono,
    cargo,
    numeroJunta: numeroJunta || null,
    yaTuvoUsuario,
    // El médico interno usa el servicio como asignación clínica y no debe
    // enviarse una especialidad a SIS.
    especialidad: esMedicoInterno ? "" : especialidad,
    esResidente,
    servicio,
    ...(servicioNoListado && !servicio ? { servicioNoListado: true } : {}),
    autorizadoPor,
    estado: "pendiente",
    creadoEn: FieldValue.serverTimestamp(),
    actualizadoEn: FieldValue.serverTimestamp(),
  });
  // El globo del menú escucha el resumen: avisa que entró una solicitud.
  await publicarResumenSis("usuario");

  return NextResponse.json({ ok: true });
}

// GET privado para la bandeja de Administración.
export async function GET(req: NextRequest) {
  const rol = await obtenerRolLector(req);
  if (!rol) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  // Resumen liviano para el aviso del menú: el número de pendientes (por
  // agregación) y las últimas solicitudes, no todas las pendientes. El globo ya
  // no sondea esta ruta: escucha `configuracion/solicitudes_sis` y solo la
  // llama cuando entra una solicitud, para saber a quién anunciar.
  const parametros = new URL(req.url).searchParams;
  if (parametros.get("resumen") === "pendientes") {
    const veReposiciones = veReposicionesSis(rol);
    const { conteo, recientes } = await leerResumenSis({ fresco: parametros.get("fresco") === "1" });
    return NextResponse.json({
      pendientes: pendientesParaRol(conteo, veReposiciones),
      solicitudes: recientes.filter((s) => veReposiciones || s.tipo === "usuario"),
    });
  }

  // DIMES consulta la misma bandeja completa que Administración. Su permiso es
  // solo de lectura: el endpoint PATCH continúa reservado exclusivamente al admin.
  // Al abrir la bandeja se comprueba de paso que el globo del menú esté al día
  // (un estado cambiado por fuera de la API lo deja desfasado).
  const [snap] = await Promise.all([
    adminDb.collection(SOLICITUDES).orderBy("creadoEn", "desc").limit(300).get(),
    comprobarResumenSis(),
  ]);
  const solicitudes = snap.docs.map((doc) => {
    const data = doc.data();
    const {
      llaveSisArchivoStoragePath: _rutaLlaveSis,
      llaveSisArchivoNombre: _nombreLlaveSis,
      llaveSisArchivoTamano: _tamanoLlaveSis,
      llaveSisArchivoTipo: _tipoLlaveSis,
      llaveSisArchivoSubidoPorId: _subidoPorLlaveSis,
      llaveSisArchivoSubidoPorNombre: _subidoPorNombreLlaveSis,
      llaveSisArchivoSubidoEn: _subidoEnLlaveSis,
      ...datosSolicitud
    } = data;
    const llaveSis = rol === "admin" || rol === "asistente_esdomed"
      ? {
          llaveSisArchivoNombre: texto(_nombreLlaveSis, 180) || null,
          llaveSisArchivoTamano: Number(_tamanoLlaveSis ?? 0) || null,
          llaveSisArchivoSubidoPorNombre: texto(_subidoPorNombreLlaveSis, 120) || null,
          llaveSisArchivoSubidoEn: fechaIso(_subidoEnLlaveSis),
        }
      : {};
    return {
      id: doc.id,
      ...datosSolicitud,
      ...llaveSis,
      creadoEn: fechaIso(data.creadoEn),
      actualizadoEn: fechaIso(data.actualizadoEn),
      estadoActualizadoEn: fechaIso(data.estadoActualizadoEn),
      llavesSisEnviadasEn: fechaIso(data.llavesSisEnviadasEn),
    };
  }).sort((a, b) => String(b.creadoEn ?? "").localeCompare(String(a.creadoEn ?? "")));
  return NextResponse.json(solicitudes);
}
