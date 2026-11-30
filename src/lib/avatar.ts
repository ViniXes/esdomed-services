// Foto de perfil: se recorta al centro (cuadrada), se reduce a LADO_FOTO px y
// se comprime en el navegador antes de subirla a Storage `avatares/{uid}`.
// Así la foto pesa unos pocos KB y la regla de Storage puede limitarla a 1 MB.

import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { storage } from "@/lib/firebase";
import { LADO_FOTO } from "@/lib/cuenta";

function cargarImagen(archivo: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("No se pudo leer la imagen.")); };
    img.src = url;
  });
}

function aBlob(canvas: HTMLCanvasElement, tipo: string, calidad: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, tipo, calidad));
}

/** Recorta al centro, reduce a LADO_FOTO × LADO_FOTO y comprime (WEBP, o JPG si el navegador no sabe WEBP). */
export async function prepararFoto(archivo: Blob, lado = LADO_FOTO): Promise<Blob> {
  const img = await cargarImagen(archivo);
  const corte = Math.min(img.naturalWidth, img.naturalHeight);
  if (!corte) throw new Error("La imagen está vacía.");
  const sx = (img.naturalWidth - corte) / 2;
  const sy = (img.naturalHeight - corte) / 2;

  const canvas = document.createElement("canvas");
  canvas.width = lado;
  canvas.height = lado;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("El navegador no pudo procesar la imagen.");
  // Fondo blanco: un PNG con transparencia no queda negro al pasarlo a JPG.
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, lado, lado);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, corte, corte, 0, 0, lado, lado);

  // Safari viejo no codifica WEBP y devuelve PNG: entonces se usa JPG.
  const webp = await aBlob(canvas, "image/webp", 0.85);
  if (webp && webp.type === "image/webp") return webp;
  const jpg = await aBlob(canvas, "image/jpeg", 0.85);
  if (!jpg) throw new Error("No se pudo comprimir la imagen.");
  return jpg;
}

const refFoto = (uid: string) => ref(storage, `avatares/${uid}`);

/**
 * Sube la foto ya preparada y devuelve su URL. Se agrega `v=` con la hora para
 * que el navegador no muestre la foto anterior desde su caché (el archivo se
 * reemplaza en la misma ruta y conserva su token).
 */
export async function subirFoto(uid: string, foto: Blob): Promise<string> {
  const r = refFoto(uid);
  await uploadBytes(r, foto, { contentType: foto.type, cacheControl: "public, max-age=86400" });
  const url = await getDownloadURL(r);
  return `${url}${url.includes("?") ? "&" : "?"}v=${Date.now()}`;
}

/** Borra la foto de Storage (si ya no existía, no es error). */
export async function borrarFoto(uid: string): Promise<void> {
  try {
    await deleteObject(refFoto(uid));
  } catch (err) {
    if ((err as { code?: string } | null)?.code !== "storage/object-not-found") throw err;
  }
}
