"use client";

import { useEffect, useRef, useState } from "react";
import { updateProfile } from "firebase/auth";
import { deleteField, doc, updateDoc } from "@/lib/firestoreMeter";
import { Camera, Trash2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { Avatar } from "@/components/cuenta/Avatar";
import { borrarFoto, prepararFoto, subirFoto } from "@/lib/avatar";
import { TIPOS_FOTO, validarArchivoFoto } from "@/lib/cuenta";

function mensajeError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  if (code === "storage/unauthorized" || code === "permission-denied") {
    return "No se pudo guardar la foto: falta habilitar el permiso en el sistema. Avisa al administrador.";
  }
  if (code === "storage/retry-limit-exceeded" || code === "unavailable") {
    return "Sin conexión. Revisa la red e intenta de nuevo.";
  }
  return err instanceof Error && !code ? err.message : "No se pudo guardar la foto. Intenta de nuevo.";
}

/** Foto de perfil: elegir → vista previa (ya recortada) → guardar; o quitarla. */
export function SeccionFoto() {
  const { user, profile, actualizarPerfilLocal } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [previa, setPrevia] = useState<{ blob: Blob; url: string } | null>(null);
  const [trabajando, setTrabajando] = useState<"preparando" | "guardando" | "quitando" | null>(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  // Libera la URL temporal de la vista previa.
  useEffect(() => () => { if (previa) URL.revokeObjectURL(previa.url); }, [previa]);

  if (!user || !profile) return null;
  const actual = profile.fotoUrl ?? null;

  const elegir = async (archivo: File | undefined) => {
    setError("");
    setMensaje("");
    if (!archivo) return;
    const invalido = validarArchivoFoto(archivo);
    if (invalido) { setError(invalido); return; }
    setTrabajando("preparando");
    try {
      const blob = await prepararFoto(archivo);
      setPrevia({ blob, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo leer la imagen.");
    } finally {
      setTrabajando(null);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const guardar = async () => {
    if (!previa) return;
    setTrabajando("guardando");
    setError("");
    try {
      const url = await subirFoto(user.uid, previa.blob);
      await updateDoc(doc(db, "usuarios", user.uid), { fotoUrl: url });
      // El perfil de Auth también la lleva (photoURL), para otros clientes.
      await updateProfile(user, { photoURL: url }).catch(() => { /* no es crítico */ });
      actualizarPerfilLocal({ fotoUrl: url });
      setPrevia(null);
      setMensaje("Foto actualizada.");
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setTrabajando(null);
    }
  };

  const quitar = async () => {
    if (!confirm("¿Quitar tu foto de perfil? Se mostrarán tus iniciales.")) return;
    setTrabajando("quitando");
    setError("");
    setMensaje("");
    try {
      await updateDoc(doc(db, "usuarios", user.uid), { fotoUrl: deleteField() });
      await borrarFoto(user.uid);
      await updateProfile(user, { photoURL: null }).catch(() => { /* no es crítico */ });
      actualizarPerfilLocal({ fotoUrl: undefined });
      setMensaje("Foto quitada.");
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setTrabajando(null);
    }
  };

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <div className="flex items-center gap-4">
        <Avatar nombre={profile.nombre} fotoUrl={previa?.url ?? actual} size="lg" />
        {previa && (
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-[11rem]">
            Vista previa. Así se verá en el menú y en tu perfil.
          </p>
        )}
      </div>

      <div className="flex-1 space-y-3">
        <input
          ref={inputRef}
          type="file"
          accept={TIPOS_FOTO.join(",")}
          className="sr-only"
          id="foto-perfil"
          onChange={(e) => void elegir(e.target.files?.[0])}
        />
        <div className="flex flex-wrap gap-2">
          {previa ? (
            <>
              <button type="button" onClick={() => void guardar()} disabled={!!trabajando}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-50 transition-colors">
                {trabajando === "guardando" ? "Guardando..." : "Guardar foto"}
              </button>
              <button type="button" onClick={() => setPrevia(null)} disabled={!!trabajando}
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors">
                Cancelar
              </button>
            </>
          ) : (
            <>
              <label htmlFor="foto-perfil"
                className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200 dark:hover:bg-cyan-950 transition-colors ${trabajando ? "pointer-events-none opacity-50" : ""}`}>
                <Camera size={16} />
                {trabajando === "preparando" ? "Preparando..." : actual ? "Cambiar foto" : "Subir foto"}
              </label>
              {actual && (
                <button type="button" onClick={() => void quitar()} disabled={!!trabajando}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:border-red-300 hover:text-red-600 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:border-red-900 dark:hover:text-red-400 transition-colors">
                  <Trash2 size={15} />
                  {trabajando === "quitando" ? "Quitando..." : "Quitar"}
                </button>
              )}
            </>
          )}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          JPG, PNG o WEBP. Se recorta al centro en cuadro y se reduce a 256 × 256 px antes de subirla.
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{error}</p>
        )}
        {mensaje && (
          <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{mensaje}</p>
        )}
      </div>
    </div>
  );
}
