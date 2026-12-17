// Solicitud pública de usuario SIS: qué se captura y qué falta en cada paso. La
// misma validación en el asistente y en la API. Lógica pura: sin Firestore ni
// React.

import { duiValido, normalizarDui } from "@/lib/dui";
import {
  CARGOS_USUARIO_SIS, ESPECIALIDADES_SIS, JEFATURAS_AUTORIZADORAS_SIS, TIPOS_DOCUMENTO_SIS, normalizarNombrePersona,
} from "@/lib/solicitudesUsuarioSis";

export interface DatosSolicitudSis {
  nombre: string;
  tipoDocumento: string;
  numeroDocumento: string;
  correo: string;
  telefono: string;
  cargo: string;
  numeroJunta: string;
  esResidente: string;
  yaTuvoUsuario: string;
  servicio: string;
  /** Radiología y otros servicios que no existen en el SIS: se envía sin servicio. */
  servicioNoListado: boolean;
  especialidad: string;
  autorizadoPor: string;
}

export type CampoSolicitudSis = keyof DatosSolicitudSis;

/** Lo que falta o está mal: en qué paso del asistente se corrige y en qué campo. */
export interface FaltaSolicitudSis {
  paso: number;
  campo: CampoSolicitudSis;
  error: string;
}

export const SOLICITUD_SIS_VACIA: DatosSolicitudSis = {
  nombre: "", tipoDocumento: "", numeroDocumento: "", correo: "", telefono: "",
  cargo: "", numeroJunta: "", esResidente: "", yaTuvoUsuario: "",
  servicio: "", servicioNoListado: false, especialidad: "", autorizadoPor: "",
};

/** Pasos que capturan datos; el que sigue solo los muestra para confirmar. */
export const PASOS_CON_DATOS = 3;

const CARGOS = new Set<string>(CARGOS_USUARIO_SIS.map((c) => c.value));
const TIPOS_DOCUMENTO = new Set<string>(TIPOS_DOCUMENTO_SIS.map((t) => t.value));
const ESPECIALIDADES = new Set<string>(ESPECIALIDADES_SIS);
const JEFATURAS = new Set<string>(JEFATURAS_AUTORIZADORAS_SIS);

/** El SIS no asigna especialidad al médico interno. */
export const llevaEspecialidad = (cargo: string): boolean => cargo !== "medico_interno";

function texto(valor: unknown, max: number): string {
  return String(valor ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

const siNo = (valor: unknown): string => (valor === "si" || valor === "no" ? valor : "");

/** Lo que llegó (del formulario o de la petición), limpio y listo para validar o guardar. */
export function leerSolicitudSis(body: Record<string, unknown>): DatosSolicitudSis {
  // `dui` es como lo enviaba la primera versión del formulario.
  const tipoDocumento = texto(body.tipoDocumento ?? "dui", 30);
  const documento = texto(body.numeroDocumento ?? body.dui, 40).toUpperCase();
  const cargo = texto(body.cargo, 40);
  return {
    nombre: normalizarNombrePersona(texto(body.nombre, 120)),
    tipoDocumento,
    numeroDocumento: tipoDocumento === "dui" ? normalizarDui(documento) : documento,
    correo: texto(body.correo, 120).toLowerCase(),
    telefono: String(body.telefono ?? "").replace(/\D/g, "").slice(0, 8),
    cargo,
    numeroJunta: texto(body.numeroJunta, 50).toUpperCase(),
    esResidente: siNo(body.esResidente),
    yaTuvoUsuario: siNo(body.yaTuvoUsuario),
    servicio: texto(body.servicio, 160),
    servicioNoListado: body.servicioNoListado === true,
    especialidad: llevaEspecialidad(cargo) ? texto(body.especialidad, 100) : "",
    autorizadoPor: texto(body.autorizadoPor, 120),
  };
}

function faltaEnPaso1(d: DatosSolicitudSis): [CampoSolicitudSis, string] | null {
  const partes = d.nombre.split(/[\s'-]+/u).filter(Boolean);
  if (d.nombre.length < 5 || partes.length < 2) return ["nombre", "Escribe el nombre completo tal como aparece en el DUI o documento."];
  if (!TIPOS_DOCUMENTO.has(d.tipoDocumento)) return ["tipoDocumento", "Selecciona el tipo de documento."];
  if (d.tipoDocumento === "dui") {
    if (!duiValido(d.numeroDocumento)) return ["numeroDocumento", "El DUI debe tener 9 dígitos (formato 00000000-0)."];
  } else if (!/^[A-Z0-9][A-Z0-9 ./-]{1,39}$/.test(d.numeroDocumento)) {
    return ["numeroDocumento", "Escribe un número de documento válido."];
  }
  if (!/^\S+@\S+\.\S+$/.test(d.correo)) return ["correo", "Escribe un correo electrónico válido."];
  if (!/^\d{8}$/.test(d.telefono)) return ["telefono", "El teléfono debe tener 8 dígitos."];
  return null;
}

function faltaEnPaso2(d: DatosSolicitudSis): [CampoSolicitudSis, string] | null {
  if (!CARGOS.has(d.cargo)) return ["cargo", "Selecciona el tipo de empleado."];
  if (!d.esResidente) return ["esResidente", "Indica si eres médico residente."];
  if (!d.yaTuvoUsuario) return ["yaTuvoUsuario", "Indica si ya has tenido usuario en SIS."];
  return null;
}

function faltaEnPaso3(d: DatosSolicitudSis): [CampoSolicitudSis, string] | null {
  // Sin servicio solo si marcó que el suyo no está en la lista. Que el elegido
  // siga habilitado lo comprueba el servidor contra el catálogo vivo.
  if (!d.servicio && !d.servicioNoListado) return ["servicio", "Selecciona el servicio al que serás asignado."];
  if (d.especialidad && !ESPECIALIDADES.has(d.especialidad)) return ["especialidad", "Selecciona una especialidad de la lista."];
  if (!JEFATURAS.has(d.autorizadoPor)) return ["autorizadoPor", "Selecciona la jefatura que autoriza."];
  return null;
}

/** Lo primero que falta en un paso, o null si está completo. */
export function faltaEnPaso(datos: DatosSolicitudSis, paso: number): FaltaSolicitudSis | null {
  const falta = paso === 1 ? faltaEnPaso1(datos) : paso === 2 ? faltaEnPaso2(datos) : paso === 3 ? faltaEnPaso3(datos) : null;
  return falta && { paso, campo: falta[0], error: falta[1] };
}

/** Lo primero que falta en toda la solicitud, o null si se puede enviar. */
export function faltaEnSolicitud(datos: DatosSolicitudSis): FaltaSolicitudSis | null {
  for (let paso = 1; paso <= PASOS_CON_DATOS; paso += 1) {
    const falta = faltaEnPaso(datos, paso);
    if (falta) return falta;
  }
  return null;
}

// ── Búsqueda en las listas ──
// Otras palabras con las que la gente busca una opción que el SIS escribe de
// otra forma. Solo sirven para encontrarla: lo que se ve y se guarda es lo del SIS.

/** "Medicina Interna-BM-Hospitalización-MINSAL" → también "hospitalizacion" o "bienestar magisterial". */
export function palabrasDeEspecialidad(especialidad: string): string {
  const partes = especialidad.split("-").map((p) => p.trim());
  return [...partes, ...(partes.includes("BM") ? ["Bienestar Magisterial"] : [])].join(" ");
}

/** "Unidad de Cuidados Intensivos…" → también "UCI"; intermedios, "UCIN"; BM, "Bienestar Magisterial". */
export function palabrasDeServicio(servicio: string): string {
  const palabras: string[] = [];
  if (/intensivos/i.test(servicio)) palabras.push("UCI");
  if (/intermedios/i.test(servicio)) palabras.push("UCIN");
  if (/\bBM\b/.test(servicio)) palabras.push("Bienestar Magisterial");
  return palabras.join(" ");
}
