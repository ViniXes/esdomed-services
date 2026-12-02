import { deleteObject, getDownloadURL, listAll, ref, uploadBytes } from "firebase/storage";
import { storage } from "@/lib/firebase";

// Copia del PDF "Reporte Descuentos" de RRHH, para revisar después un caso
// raro tal como venía (pedido del usuario, 2026-12-02: un descuento doble que
// solo se podía comprobar en el documento). Una copia por mes en
// `reportes_marcacion/{YYYY-MM}.pdf` (volver a subir el mes la reemplaza) y
// solo las MAX_RESPALDOS más recientes por mes del reporte: al guardar la 13.ª
// se borra la del mes más viejo. Solo el admin las sube, abre y borra
// (storage.rules).

export const CARPETA_RESPALDO = "reportes_marcacion";
export const MAX_RESPALDOS = 12;

const rutaDe = (periodo: string) => `${CARPETA_RESPALDO}/${periodo}.pdf`;

/** Nombres de archivo que sobran: todos menos los `max` de mes más reciente. Pura. */
export function respaldosSobrantes(nombres: string[], max = MAX_RESPALDOS): string[] {
  const deMes = nombres.filter((n) => /^\d{4}-\d{2}\.pdf$/.test(n)).sort(); // YYYY-MM ordena por fecha
  return deMes.slice(0, Math.max(0, deMes.length - max));
}

/** Guarda (o reemplaza) la copia del mes y borra las que pasen del tope. */
export async function guardarPdfDelMes(periodo: string, archivo: File): Promise<void> {
  await uploadBytes(ref(storage, rutaDe(periodo)), archivo, { contentType: "application/pdf" });
  const { items } = await listAll(ref(storage, CARPETA_RESPALDO));
  const sobran = respaldosSobrantes(items.map((i) => i.name));
  await Promise.all(sobran.map((n) => deleteObject(ref(storage, `${CARPETA_RESPALDO}/${n}`))));
}

/** Enlace para abrir la copia del mes, o null si no hay (anterior al respaldo o ya rotada). */
export async function urlPdfDelMes(periodo: string): Promise<string | null> {
  try {
    return await getDownloadURL(ref(storage, rutaDe(periodo)));
  } catch (e) {
    if ((e as { code?: string })?.code === "storage/object-not-found") return null;
    throw e;
  }
}
