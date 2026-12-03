// Lado servidor del globo de "Solicitudes SIS" (ver `solicitudesSisResumen.ts`).
// Solo para rutas de API: usa el Admin SDK.

import { FieldValue, type Timestamp } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase-admin";
import {
  CAMPO_LLEGADA,
  COLECCION_REPOSICIONES_SIS,
  COLECCION_SOLICITUDES_SIS,
  DOC_RESUMEN_SIS,
  RECIENTES_POR_TIPO,
  conteoDelResumen,
  decidirEscrituraResumen,
  esPosterior,
  type ConteoSis,
  type SolicitudSisResumen,
  type TipoSolicitudSis,
} from "@/lib/solicitudesSisResumen";

export interface ResumenSis {
  conteo: ConteoSis;
  /** Las pendientes entre las últimas solicitudes de cada tipo, para el aviso. */
  recientes: SolicitudSisResumen[];
}

/** Un conteo y el instante de la base de datos al que corresponde. */
interface ConteoLeido {
  conteo: ConteoSis;
  leidoEn: Timestamp;
}

const refResumen = () => adminDb.collection(DOC_RESUMEN_SIS.coleccion).doc(DOC_RESUMEN_SIS.id);

function texto(valor: unknown, max: number) {
  return String(valor ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function fechaIso(valor: unknown) {
  return (valor as { toDate?: () => Date } | undefined)?.toDate?.().toISOString() ?? null;
}

/** Pendientes de cada colección por agregación: una lectura cada una, haya las que haya. */
async function contarPendientes(): Promise<ConteoLeido> {
  const [usuarios, reposiciones] = await Promise.all([
    adminDb.collection(COLECCION_SOLICITUDES_SIS).where("estado", "==", "pendiente").count().get(),
    adminDb.collection(COLECCION_REPOSICIONES_SIS).where("estado", "==", "pendiente").count().get(),
  ]);
  return {
    conteo: { usuarios: usuarios.data().count, reposiciones: reposiciones.data().count },
    // La más vieja de las dos lecturas: ambos conteos son al menos así de recientes.
    leidoEn: esPosterior(usuarios.readTime, reposiciones.readTime) ? reposiciones.readTime : usuarios.readTime,
  };
}

const INTENTOS_ESCRITURA = 8;

/** La escritura condicionada falló porque otro escribió (o creó) el resumen primero. */
function otroEscribioAntes(error: unknown) {
  const codigo = (error as { code?: unknown } | null)?.code;
  return codigo === 6 /* ALREADY_EXISTS */ || codigo === 9 /* FAILED_PRECONDITION */;
}

/**
 * Deja el documento-resumen con el conteo dado. Qué se escribe lo decide
 * `decidirEscrituraResumen()`: un conteo más viejo nunca pisa a uno más nuevo.
 *
 * Lee, decide y escribe "solo si nadie escribió entre tanto"; si alguien se
 * adelantó, vuelve a leer. Sin transacción a propósito: dos transacciones a la
 * vez sobre el mismo documento se bloquean entre sí y tardan segundos (medido
 * con el emulador: respuestas de más de 10 s y "Transaction lock timeout").
 */
async function escribirResumen(
  leido: ConteoLeido,
  opciones: { llegada?: TipoSolicitudSis; cambio?: boolean } = {},
) {
  const { conteo, leidoEn } = leido;
  const { llegada, cambio = false } = opciones;
  const ref = refResumen();
  const ahora = FieldValue.serverTimestamp();
  const horaLlegada = llegada ? { [CAMPO_LLEGADA[llegada]]: ahora } : {};

  for (let intento = 1; ; intento++) {
    const actual = await ref.get();
    const datos = actual.data();
    const escritura = decidirEscrituraResumen({
      existe: actual.exists,
      publicado: conteoDelResumen(datos),
      contadoEn: datos?.contadoEn as Timestamp | undefined,
      conteo,
      leidoEn,
      llegada: Boolean(llegada),
      cambio,
    });
    if (escritura === "nada") return;
    try {
      if (!actual.exists) {
        // Al nacer, "la última llegada" es ahora: nada anterior se anuncia como nuevo.
        await ref.create({
          ...conteo,
          contadoEn: leidoEn,
          actualizadoEn: ahora,
          [CAMPO_LLEGADA.usuario]: ahora,
          [CAMPO_LLEGADA.reposicion_llave]: ahora,
        });
      } else {
        const cambios = escritura === "conteo"
          ? { ...conteo, contadoEn: leidoEn, actualizadoEn: ahora, ...horaLlegada }
          : { actualizadoEn: ahora, ...horaLlegada };
        await ref.update(cambios, { lastUpdateTime: actual.updateTime });
      }
      return;
    } catch (error) {
      if (!otroEscribioAntes(error) || intento >= INTENTOS_ESCRITURA) throw error;
      await new Promise((seguir) => setTimeout(seguir, 20 + Math.random() * 40 * intento));
    }
  }
}

// Copia en memoria para las pestañas que aún sondean con la versión anterior
// del menú (hasta que se recarguen): varias pestañas comparten una lectura.
const VIGENCIA_MS = 60_000;
let copia: { ms: number; valor: ResumenSis } | null = null;

/**
 * Recuenta las pendientes y publica el resumen. Llamar después de crear una
 * solicitud (`llegada` = su tipo) o de un cambio de estado que mueva el número
 * de pendientes. Nunca lanza: la solicitud ya quedó guardada y el resumen se
 * corrige en el siguiente cambio o al abrir la bandeja.
 */
export async function publicarResumenSis(llegada?: TipoSolicitudSis): Promise<void> {
  copia = null;
  try {
    await escribirResumen(await contarPendientes(), { llegada, cambio: true });
  } catch (error) {
    console.error("No se pudo publicar el resumen de solicitudes SIS", error);
  }
}

/**
 * Comprueba que el resumen publicado coincida con las pendientes y lo corrige
 * si no (un estado cambiado por fuera de la API). No escribe si ya coincide.
 * Lo llama la bandeja al abrirse. Nunca lanza.
 */
export async function comprobarResumenSis(): Promise<void> {
  try {
    await escribirResumen(await contarPendientes());
  } catch (error) {
    console.error("No se pudo comprobar el resumen de solicitudes SIS", error);
  }
}

function pendientesDe(
  docs: FirebaseFirestore.QueryDocumentSnapshot[],
  tipo: TipoSolicitudSis,
): SolicitudSisResumen[] {
  return docs
    .filter((doc) => String(doc.data().estado ?? "") === "pendiente")
    .map((doc) => {
      const data = doc.data();
      return tipo === "usuario"
        ? { id: doc.id, nombre: texto(data.nombre, 120), servicio: texto(data.servicio, 160), creadoEn: fechaIso(data.creadoEn), tipo }
        : {
            id: doc.id,
            nombre: texto(data.medicoNombre, 120),
            servicio: Array.isArray(data.medicoServicios)
              ? data.medicoServicios.map((item: unknown) => texto(item, 100)).filter(Boolean).join(" / ")
              : "",
            creadoEn: fechaIso(data.creadoEn),
            tipo,
          };
    });
}

/**
 * Conteo de pendientes y las últimas solicitudes de cada tipo, para el aviso
 * del menú. Cuesta lo mismo haya 2 o 200 pendientes. De paso corrige el
 * resumen publicado si quedó desfasado (primer uso, cambio hecho por fuera).
 * `fresco` salta la copia en memoria: lo usa el menú cuando acaba de llegar algo.
 */
export async function leerResumenSis(opciones: { fresco?: boolean } = {}): Promise<ResumenSis> {
  if (!opciones.fresco && copia && Date.now() - copia.ms < VIGENCIA_MS) return copia.valor;

  const [leido, usuarios, reposiciones] = await Promise.all([
    contarPendientes(),
    adminDb.collection(COLECCION_SOLICITUDES_SIS).orderBy("creadoEn", "desc").limit(RECIENTES_POR_TIPO).get(),
    adminDb.collection(COLECCION_REPOSICIONES_SIS).orderBy("creadoEn", "desc").limit(RECIENTES_POR_TIPO).get(),
  ]);
  const valor: ResumenSis = {
    conteo: leido.conteo,
    recientes: [...pendientesDe(usuarios.docs, "usuario"), ...pendientesDe(reposiciones.docs, "reposicion_llave")],
  };
  try {
    await escribirResumen(leido);
  } catch (error) {
    console.error("No se pudo corregir el resumen de solicitudes SIS", error);
  }
  copia = { ms: Date.now(), valor };
  return valor;
}
