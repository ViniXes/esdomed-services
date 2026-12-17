// Lado servidor de la Unificación de expedientes (ver `unificacionesExpediente.ts`).
// Solo para rutas de API: usa el Admin SDK. La colección no tiene reglas: el
// navegador nunca la lee ni la escribe.

import { FieldPath, FieldValue, type DocumentSnapshot, type Query, type QueryDocumentSnapshot } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { anulaUnificacion } from "@/lib/accesoUnificaciones";
import { COLECCION_FECHA_GENERICA, DOC_FECHA_GENERICA, type MarcaFG } from "@/lib/consultaExterna/fechaGenerica";
import type { QuienLlama } from "@/lib/quienLlama";
import { hoyElSalvador } from "@/lib/sisFormato";
import { fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import {
  COLECCION_UNIFICACIONES, ordenarUnificaciones,
  type DatosUnificacion, type OrigenUnificacion, type PacienteDeExpediente, type ParUnificado, type RangoFechas, type Unificacion,
} from "@/lib/unificacionesExpediente";

const coleccion = () => adminDb.collection(COLECCION_UNIFICACIONES);
const listaFechaGenerica = () => adminDb.collection(COLECCION_FECHA_GENERICA).doc(DOC_FECHA_GENERICA);

function texto(valor: unknown): string {
  return String(valor ?? "").replace(/\s+/g, " ").trim();
}

function fechaIso(valor: unknown): string | null {
  return (valor as { toDate?: () => Date } | undefined)?.toDate?.().toISOString() ?? null;
}

const vigente = (doc: DocumentSnapshot): boolean => doc.exists && doc.data()?.estado !== "anulada";

// ── Listado ──

/** El documento tal como lo ve la pantalla: sin uids. */
function aUnificacion(doc: QueryDocumentSnapshot, quien: QuienLlama): Unificacion {
  const d = doc.data();
  const anulada = d.estado === "anulada";
  return {
    id: doc.id,
    expedienteQueda: texto(d.expedienteQueda),
    expedienteDescartado: texto(d.expedienteDescartado),
    paciente: texto(d.paciente),
    fechaUnificacion: texto(d.fechaUnificacion),
    observacion: texto(d.observacion),
    estado: anulada ? "anulada" : "vigente",
    origen: d.origen === "fecha_generica" ? "fecha_generica" : "reporte",
    reportadoPorNombre: texto(d.reportadoPorNombre),
    reportadoEn: fechaIso(d.reportadoEn),
    anuladaPorNombre: texto(d.anuladaPorNombre) || null,
    anuladaEn: fechaIso(d.anuladaEn),
    motivoAnulacion: texto(d.motivoAnulacion) || null,
    puedeAnular: !anulada && anulaUnificacion(quien.rol, quien.uid, texto(d.reportadoPorId)),
  };
}

/** Las unificaciones de esas fechas, también las anuladas. Sin tope: de aquí sale el informe. */
export async function leerUnificaciones({ desde, hasta }: RangoFechas, quien: QuienLlama): Promise<Unificacion[]> {
  let consulta: Query = coleccion();
  if (desde) consulta = consulta.where("fechaUnificacion", ">=", desde);
  if (hasta) consulta = consulta.where("fechaUnificacion", "<=", hasta);
  const snap = await consulta.get();
  return ordenarUnificaciones(snap.docs.map((doc) => aUnificacion(doc, quien)));
}

// ── Reportar y anular ──

/** Uno de los dos expedientes ya se había descartado; el mensaje dice con cuál se unificó. */
export class UnificacionEnConflicto extends Error {
  constructor(previa: QueryDocumentSnapshot) {
    const d = previa.data();
    super(
      `El expediente ${texto(d.expedienteDescartado)} ya se descartó: se unificó con ${texto(d.expedienteQueda)} `
      + `(${fechaBajaTexto(texto(d.fechaUnificacion))}, reportó ${texto(d.reportadoPorNombre) || "—"}).`,
    );
    this.name = "UnificacionEnConflicto";
  }
}

/** Unificaciones vigentes que ya descartaron alguno de estos expedientes. */
const descartesDe = (expedientes: string[]) => coleccion().where("expedienteDescartado", "in", expedientes);

function documentoNuevo(datos: DatosUnificacion, origen: OrigenUnificacion, quien: QuienLlama) {
  return {
    expedienteQueda: datos.expedienteQueda,
    expedienteDescartado: datos.expedienteDescartado,
    paciente: datos.paciente,
    fechaUnificacion: datos.fechaUnificacion,
    observacion: datos.observacion,
    estado: "vigente",
    origen,
    reportadoPorId: quien.uid,
    reportadoPorNombre: quien.nombre,
    reportadoEn: FieldValue.serverTimestamp(),
  };
}

function camposAnulacion(motivo: string, quien: QuienLlama) {
  return {
    estado: "anulada",
    anuladaPorId: quien.uid,
    anuladaPorNombre: quien.nombre,
    anuladaEn: FieldValue.serverTimestamp(),
    motivoAnulacion: motivo,
  };
}

/**
 * Guarda la unificación con quién la reporta y la hora del servidor. Un
 * expediente ya descartado no puede volver a usarse, ni para quedar ni para
 * descartarse: con eso tampoco se repite la misma pareja, en ningún orden. Va
 * en la transacción para que dos reportes a la vez no dupliquen.
 */
export async function crearUnificacion(datos: DatosUnificacion, quien: QuienLlama): Promise<string> {
  const ref = coleccion().doc();
  await adminDb.runTransaction(async (tx) => {
    const previas = await tx.get(descartesDe([datos.expedienteDescartado, datos.expedienteQueda]));
    const choque = previas.docs.find(vigente);
    if (choque) throw new UnificacionEnConflicto(choque);
    tx.create(ref, documentoNuevo(datos, "reporte", quien));
  });
  return ref.id;
}

export type ResultadoAnulacion = "anulada" | "no_existe" | "ya_anulada" | "sin_permiso";

/**
 * Anula una unificación reportada por error. No se borra: queda en el listado
 * con quién la anuló, cuándo y por qué. Si nació de una marca de Fecha genérica,
 * el paciente vuelve ahí a pendiente, para que las dos pantallas digan lo mismo.
 */
export async function anularUnificacion(id: string, motivo: string, quien: QuienLlama): Promise<ResultadoAnulacion> {
  const ref = coleccion().doc(id);
  return adminDb.runTransaction(async (tx): Promise<ResultadoAnulacion> => {
    const snap = await tx.get(ref);
    const d = snap.data();
    if (!d) return "no_existe";
    if (d.estado === "anulada") return "ya_anulada";
    if (!anulaUnificacion(quien.rol, quien.uid, texto(d.reportadoPorId))) return "sin_permiso";
    if (d.origen === "fecha_generica") {
      const marca = (await tx.get(listaFechaGenerica())).data()?.marcas?.[d.expedienteDescartado] as MarcaFG | undefined;
      if (marca?.estado === "unificado" && marca.unificadoCon === d.expedienteQueda) {
        tx.update(listaFechaGenerica(), new FieldPath("marcas", d.expedienteDescartado), { estado: "pendiente" });
      }
    }
    tx.update(ref, camposAnulacion(motivo, quien));
    return "anulada";
  });
}

/**
 * Guarda lo marcado en Fecha genérica y deja el listado de unificaciones igual:
 * "Unificado con…" lo registra (si esa misma no estaba ya reportada) y deshacer
 * o cambiar la marca anula la que había nacido de ella. Una reportada aparte no
 * se toca desde ahí.
 */
export async function guardarMarcaFechaGenerica(
  { expediente, marca, paciente }: { expediente: string; marca: MarcaFG; paciente: string },
  quien: QuienLlama,
): Promise<void> {
  const destino = marca.estado === "unificado" ? marca.unificadoCon ?? "" : "";
  await adminDb.runTransaction(async (tx) => {
    const [lista, previas] = await Promise.all([
      tx.get(listaFechaGenerica()),
      tx.get(descartesDe(destino ? [expediente, destino] : [expediente])),
    ]);
    const vigentes = previas.docs.filter(vigente);
    const suya = vigentes.find((doc) => doc.data().expedienteDescartado === expediente);
    const yaReportada = !!suya && !!destino && suya.data().expedienteQueda === destino;

    if (suya && !yaReportada) {
      if (suya.data().origen === "fecha_generica") {
        tx.update(suya.ref, camposAnulacion(destino ? "Se cambió la marca en Fecha genérica." : "Se deshizo la marca en Fecha genérica.", quien));
      } else if (destino) {
        throw new UnificacionEnConflicto(suya);
      }
    }
    if (destino && !yaReportada) {
      const choque = vigentes.find((doc) => doc.data().expedienteDescartado === destino);
      if (choque) throw new UnificacionEnConflicto(choque);
      tx.create(coleccion().doc(), documentoNuevo({
        expedienteQueda: destino,
        expedienteDescartado: expediente,
        paciente,
        fechaUnificacion: hoyElSalvador(),
        observacion: "",
      }, "fecha_generica", quien));
    }

    // Solo se escribe la marca de este paciente: otra persona puede estar marcando otro.
    if (lista.exists) tx.update(listaFechaGenerica(), new FieldPath("marcas", expediente), marca);
    else tx.set(listaFechaGenerica(), { marcas: { [expediente]: marca } });
  });
}

// ── Avisos ──

const LOTE_IN = 30; // límite de valores de Firestore para el operador "in"

/**
 * Las unificaciones vigentes de estos expedientes y las que se encadenan con
 * ellas (A → B y B → C). Un expediente sin unificar cuesta dos consultas vacías.
 */
export async function unificacionesDe(expedientes: string[]): Promise<ParUnificado[]> {
  const pares = new Map<string, ParUnificado>();
  const revisados = new Set<string>();
  let porRevisar = [...new Set(expedientes)];
  while (porRevisar.length > 0) {
    porRevisar.forEach((e) => revisados.add(e));
    const lotes: string[][] = [];
    for (let i = 0; i < porRevisar.length; i += LOTE_IN) lotes.push(porRevisar.slice(i, i + LOTE_IN));
    const encontradas = await Promise.all(lotes.flatMap((lote) => [
      descartesDe(lote).get(),
      coleccion().where("expedienteQueda", "in", lote).get(),
    ]));
    for (const doc of encontradas.flatMap((snap) => snap.docs).filter(vigente)) {
      const d = doc.data();
      pares.set(doc.id, {
        expedienteQueda: texto(d.expedienteQueda),
        expedienteDescartado: texto(d.expedienteDescartado),
        fechaUnificacion: texto(d.fechaUnificacion),
      });
    }
    porRevisar = [...new Set([...pares.values()].flatMap((p) => [p.expedienteQueda, p.expedienteDescartado]))]
      .filter((e) => !revisados.has(e));
  }
  return [...pares.values()];
}

// ── El paciente de un expediente ──

const apellidosYNombres = (d: FirebaseFirestore.DocumentData | undefined): string =>
  [texto(d?.apellidos), texto(d?.nombres)].filter(Boolean).join(", ");

/** Día de nacimiento en El Salvador: se guarda como la medianoche local. */
function nacimientoIso(valor: unknown): string {
  const fecha = (valor as { toDate?: () => Date } | null | undefined)?.toDate?.();
  return fecha ? hoyElSalvador(fecha) : "";
}

/**
 * Lo que services sabe de un expediente. Primero el padrón y sus ingresos; si no
 * está, las agendas de Consulta Externa, las citas 2027 y lo atendido en
 * emergencia, que solo traen el nombre.
 */
export async function pacienteDeExpediente(expediente: string): Promise<PacienteDeExpediente> {
  const [persona, ingresos, descartes] = await Promise.all([
    adminDb.collection("personas").doc(expediente).get(),
    adminDb.collection("pacientes").where("expediente", "==", expediente)
      .select("estado", "apellidos", "nombres", "dui", "fechaNacimiento", "servicioActual", "camaActual").get(),
    descartesDe([expediente]).get(),
  ]);

  const activo = ingresos.docs.find((doc) => doc.data().estado === "activo")?.data();
  const conocido = persona.data() ?? activo ?? ingresos.docs[0]?.data();
  let nombre = apellidosYNombres(conocido);
  let dui = texto(conocido?.dui);
  let fuente = nombre ? "Padrón de pacientes" : "";

  if (!nombre) {
    const otras: { coleccion: string; campo: string; fuente: string }[] = [
      { coleccion: "consulta_externa_citas", campo: "paciente", fuente: "Agenda de Consulta Externa" },
      { coleccion: "consulta_externa_citas_programadas", campo: "paciente", fuente: "Citas 2027" },
      { coleccion: "atenciones_emergencia", campo: "pacienteNombre", fuente: "Atendidos en emergencia" },
    ];
    for (const o of otras) {
      const snap = await adminDb.collection(o.coleccion).where("expediente", "==", expediente).limit(5).get();
      const d = snap.docs.map((doc) => doc.data()).find((x) => texto(x[o.campo]));
      if (!d) continue;
      nombre = texto(d[o.campo]);
      dui = dui || texto(d.dui);
      fuente = o.fuente;
      break;
    }
  }

  const descarte = descartes.docs.find(vigente)?.data();
  return {
    expediente,
    nombre,
    dui,
    nacimiento: nacimientoIso(conocido?.fechaNacimiento),
    fuente,
    ingresoActivo: activo ? { servicio: texto(activo.servicioActual), cama: texto(activo.camaActual) } : null,
    descartado: descarte
      ? {
          expedienteQueda: texto(descarte.expedienteQueda),
          fechaUnificacion: texto(descarte.fechaUnificacion),
          reportadoPorNombre: texto(descarte.reportadoPorNombre),
        }
      : null,
  };
}
