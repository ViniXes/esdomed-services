// Lado servidor de las certificaciones del RNPN (ver `certificacionesRnpn.ts`).
// Solo para rutas de API: usa el Admin SDK. La colección no tiene reglas: el
// navegador nunca la lee ni la escribe.

import { FieldValue, Timestamp, type DocumentSnapshot, type Query } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import { puedeCertificacion, type AccionCertificacion } from "@/lib/accesoCertificacionesRnpn";
import type { QuienLlama } from "@/lib/quienLlama";
import { expedientesRelacionados, type RangoFechas } from "@/lib/unificacionesExpediente";
import { unificacionesDe } from "@/lib/unificacionesExpedienteServidor";
import {
  COLECCION_CERTIFICACIONES, DOC_RESUMEN_CERTIFICACIONES, contarPendientes, conteoCertificaciones, ordenarCertificaciones, ubicacionCertificacion,
  type AccionHistorial, type Certificacion, type Comentario, type ConteoCertificaciones, type DatosCertificacion, type EstadoCertificacion, type PasoHistorial,
  type UbicacionCertificacion,
} from "@/lib/certificacionesRnpn";

const coleccion = () => adminDb.collection(COLECCION_CERTIFICACIONES);
const refResumen = () => adminDb.collection(DOC_RESUMEN_CERTIFICACIONES.coleccion).doc(DOC_RESUMEN_CERTIFICACIONES.id);
/** Los estados que esperan algo de una de las dos áreas. */
const PENDIENTES: EstadoCertificacion[] = ["entregada", "no_recibida"];
const LOTE_IN = 30; // límite de valores de Firestore para el operador "in"

const texto = (valor: unknown): string => String(valor ?? "").replace(/\s+/g, " ").trim();
const fechaIso = (valor: unknown): string | null => (valor as { toDate?: () => Date } | undefined)?.toDate?.().toISOString() ?? null;

// ── Lectura ──

/** Cuáles de estos expedientes tienen una defunción confirmada. Se mira al leer: pudo fallecer después de la entrega. */
async function fallecidosEntre(expedientes: string[]): Promise<Set<string>> {
  const unicos = [...new Set(expedientes)];
  const lotes: string[][] = [];
  for (let i = 0; i < unicos.length; i += LOTE_IN) lotes.push(unicos.slice(i, i + LOTE_IN));
  const snaps = await Promise.all(lotes.map((lote) =>
    adminDb.collection("notificaciones_fallecidos").where("pacienteExpediente", "in", lote).select("pacienteExpediente", "estado").get()));
  return new Set(
    snaps.flatMap((s) => s.docs).map((d) => d.data()).filter((d) => d.estado === "confirmado").map((d) => texto(d.pacienteExpediente)),
  );
}

/**
 * El documento tal como lo ve la pantalla: sin uids. La bitácora es de ESDOMED y
 * solo va si se pide (`conBitacora`): olvidarlo la esconde, no la muestra de más.
 */
function aCertificacion(doc: DocumentSnapshot, fallecidos: Set<string>, conBitacora: boolean): Certificacion {
  const d = doc.data() ?? {};
  return {
    id: doc.id,
    expediente: texto(d.expediente),
    paciente: texto(d.paciente),
    tipo: texto(d.tipo),
    tipoDetalle: texto(d.tipoDetalle),
    numero: texto(d.numero),
    observacion: texto(d.observacion),
    fechaEntrega: texto(d.fechaEntrega),
    estado: d.estado as EstadoCertificacion,
    entregadaPorNombre: texto(d.entregadaPorNombre),
    entregadaEn: fechaIso(d.entregadaEn),
    recibidaPorNombre: texto(d.recibidaPorNombre),
    recibidaEn: fechaIso(d.recibidaEn),
    ubicacion: (d.ubicacion as UbicacionCertificacion | undefined) ?? null,
    motivo: texto(d.motivo),
    fallecido: fallecidos.has(texto(d.expediente)),
    historial: (Array.isArray(d.historial) ? d.historial : []).map((h): PasoHistorial => ({
      accion: h.accion as AccionHistorial, porNombre: texto(h.porNombre), en: fechaIso(h.en), detalle: texto(h.detalle),
    })),
    comentarios: (conBitacora && Array.isArray(d.comentarios) ? d.comentarios : []).map((c): Comentario => ({
      texto: String(c.texto ?? ""), porNombre: texto(c.porNombre), en: fechaIso(c.en),
    })),
  };
}

async function leer(consulta: Query, conBitacora = false): Promise<Certificacion[]> {
  const { docs } = await consulta.get();
  const fallecidos = await fallecidosEntre(docs.map((d) => texto(d.data().expediente)));
  return ordenarCertificaciones(docs.map((d) => aCertificacion(d, fallecidos, conBitacora)));
}

/** Las que esperan algo de una de las dos áreas. De paso corrige el contador del menú si quedó desfasado. */
export async function leerPendientes(): Promise<Certificacion[]> {
  const [lista, resumen] = await Promise.all([
    leer(coleccion().where("estado", "in", PENDIENTES)),
    refResumen().get(),
  ]);
  const real = contarPendientes(lista);
  const publicado = conteoCertificaciones(resumen.data());
  if (real.porConfirmar !== publicado.porConfirmar || real.noRecibidas !== publicado.noRecibidas) {
    await corregirResumen().catch((error) => console.error("No se pudo corregir el contador de certificaciones RNPN", error));
  }
  return lista;
}

/** Todo lo entregado en esas fechas, en cualquier estado. Sin tope: de aquí sale el informe. */
export function leerRegistro({ desde, hasta }: RangoFechas, conBitacora: boolean): Promise<Certificacion[]> {
  let consulta: Query = coleccion();
  if (desde) consulta = consulta.where("fechaEntrega", ">=", desde);
  if (hasta) consulta = consulta.where("fechaEntrega", "<=", hasta);
  return leer(consulta, conBitacora);
}

export async function leerCertificacion(id: string, conBitacora = false): Promise<Certificacion | null> {
  const doc = await coleccion().doc(id).get();
  if (!doc.exists) return null;
  return aCertificacion(doc, await fallecidosEntre([texto(doc.data()?.expediente)]), conBitacora);
}

/** Las de un paciente (sin las anuladas), también las guardadas con otro expediente que se le unificó. */
export async function certificacionesDe(expediente: string): Promise<Certificacion[]> {
  const relacionados = expedientesRelacionados(expediente, await unificacionesDe([expediente]));
  const lista = await leer(coleccion().where("expediente", "in", [expediente, ...relacionados].slice(0, LOTE_IN)));
  return lista.filter((c) => c.estado !== "anulada");
}

// ── Contador del menú ──

/** Cambio del contador, para escribirlo junto con la certificación: los dos quedan o ninguno. */
function cambioResumen(cambio: Partial<ConteoCertificaciones>, aviso?: "llegoEn" | "devueltaEn") {
  return {
    porConfirmar: FieldValue.increment(cambio.porConfirmar ?? 0),
    noRecibidas: FieldValue.increment(cambio.noRecibidas ?? 0),
    // La hora dispara el aviso: a ESDOMED cuando llega algo, a Trabajo Social cuando se le devuelve.
    ...(aviso ? { [aviso]: FieldValue.serverTimestamp() } : {}),
  };
}

/** Lo que sale de un estado se descuenta y lo que entra a otro se suma. */
function movimiento(antes: EstadoCertificacion, despues: EstadoCertificacion): ConteoCertificaciones {
  const en = (estado: EstadoCertificacion) => Number(despues === estado) - Number(antes === estado);
  return { porConfirmar: en("entregada"), noRecibidas: en("no_recibida") };
}

/** Recuenta dentro de una transacción. Solo hace falta si alguien cambió un documento por fuera de la API. */
async function corregirResumen(): Promise<void> {
  await adminDb.runTransaction(async (tx) => {
    const [, pendientes] = await Promise.all([
      tx.get(refResumen()),
      tx.get(coleccion().where("estado", "in", PENDIENTES).select("estado")),
    ]);
    tx.set(refResumen(), { ...contarPendientes(pendientes.docs.map((d) => ({ estado: d.data().estado }))) }, { merge: true });
  });
}

// ── Escritura ──

const paso = (accion: AccionHistorial, quien: QuienLlama, detalle = "") => ({
  accion, porId: quien.uid, porNombre: quien.nombre, en: Timestamp.now(), detalle,
});

/** Trabajo Social reporta lo que entregó. Quién y a qué hora los pone el servidor. */
export async function crearEntrega(certificaciones: DatosCertificacion[], fechaEntrega: string, quien: QuienLlama): Promise<string[]> {
  const lote = adminDb.batch();
  const ids = certificaciones.map((datos) => {
    const ref = coleccion().doc();
    lote.create(ref, {
      ...datos,
      fechaEntrega,
      estado: "entregada",
      entregadaPorId: quien.uid,
      entregadaPorNombre: quien.nombre,
      entregadaEn: FieldValue.serverTimestamp(),
      historial: [paso("entrega", quien)],
    });
    return ref.id;
  });
  lote.set(refResumen(), cambioResumen({ porConfirmar: ids.length }, "llegoEn"), { merge: true });
  await lote.commit();
  return ids;
}

/**
 * ESDOMED confirma que tiene el papel y lo archiva. Las que otra persona ya
 * movió (confirmadas, anuladas) se saltan; devuelve cuántas se archivaron.
 */
export async function recibirCertificaciones(ids: string[], quien: QuienLlama): Promise<number> {
  return adminDb.runTransaction(async (tx) => {
    const docs = await tx.getAll(...ids.map((id) => coleccion().doc(id)));
    const porRecibir = docs.filter((d) => d.data()?.estado === "entregada");
    for (const doc of porRecibir) {
      tx.update(doc.ref, {
        estado: "archivada",
        recibidaPorId: quien.uid,
        recibidaPorNombre: quien.nombre,
        recibidaEn: FieldValue.serverTimestamp(),
        // Foto de dónde quedó: si el archivero cambia, las ya archivadas conservan la suya.
        ubicacion: ubicacionCertificacion(texto(doc.data()?.fechaEntrega)),
        historial: FieldValue.arrayUnion(paso("archivo", quien)),
      });
    }
    if (porRecibir.length > 0) tx.set(refResumen(), cambioResumen({ porConfirmar: -porRecibir.length }), { merge: true });
    return porRecibir.length;
  });
}

export type ResultadoCambio = "ok" | "no_existe" | "no_aplica";

/** Cambia una certificación si todavía está en un estado en que esa persona puede hacerlo. */
function cambiar(
  id: string,
  accion: AccionCertificacion,
  quien: QuienLlama,
  cambio: (antes: EstadoCertificacion) => { despues: EstadoCertificacion; datos: Record<string, unknown>; aviso?: "llegoEn" | "devueltaEn" },
): Promise<ResultadoCambio> {
  const ref = coleccion().doc(id);
  return adminDb.runTransaction(async (tx): Promise<ResultadoCambio> => {
    const antes = (await tx.get(ref)).data()?.estado as EstadoCertificacion | undefined;
    if (!antes) return "no_existe";
    if (!puedeCertificacion(accion, quien.rol, antes)) return "no_aplica";
    const { despues, datos, aviso } = cambio(antes);
    tx.update(ref, { ...datos, estado: despues });
    if (antes !== despues) tx.set(refResumen(), cambioResumen(movimiento(antes, despues), aviso), { merge: true });
    return "ok";
  });
}

/** El papel no llegó o trae un error: vuelve a Trabajo Social con el motivo. */
export const marcarNoRecibida = (id: string, motivo: string, quien: QuienLlama) =>
  cambiar(id, "no_recibida", quien, () => ({
    despues: "no_recibida",
    datos: { motivo, historial: FieldValue.arrayUnion(paso("no_recibida", quien, motivo)) },
    aviso: "devueltaEn",
  }));

/** Anular, nunca borrar: queda en el registro con quién y por qué. */
export const anularCertificacion = (id: string, motivo: string, quien: QuienLlama) =>
  cambiar(id, "anular", quien, () => ({
    despues: "anulada",
    datos: { motivo, historial: FieldValue.arrayUnion(paso("anulacion", quien, motivo)) },
  }));

/** ESDOMED anota algo en la bitácora de una archivada. Solo se agrega: lo escrito no se cambia ni se borra. */
export const comentarCertificacion = (id: string, comentario: string, quien: QuienLlama) =>
  cambiar(id, "comentar", quien, () => ({
    despues: "archivada",
    datos: { comentarios: FieldValue.arrayUnion({ texto: comentario, porId: quien.uid, porNombre: quien.nombre, en: Timestamp.now() }) },
  }));

/**
 * Trabajo Social corrige una que sigue por confirmar, o vuelve a entregar una
 * que no se recibió: esa pasa otra vez a esperar a ESDOMED, a nombre de quien la
 * entregó ahora.
 */
export const corregirCertificacion = (id: string, datos: DatosCertificacion, fechaEntrega: string, quien: QuienLlama) =>
  cambiar(id, "corregir", quien, (antes) => (antes === "entregada"
    ? { despues: "entregada", datos: { ...datos, fechaEntrega, historial: FieldValue.arrayUnion(paso("correccion", quien)) } }
    : {
        despues: "entregada",
        datos: {
          ...datos,
          fechaEntrega,
          motivo: "",
          entregadaPorId: quien.uid,
          entregadaPorNombre: quien.nombre,
          entregadaEn: FieldValue.serverTimestamp(),
          historial: FieldValue.arrayUnion(paso("nueva_entrega", quien)),
        },
        aviso: "llegoEn",
      }));
