"use client";

import { useState } from "react";
import { iniciales } from "@/lib/cuenta";

const TAMANOS = {
  sm: "h-8 w-8 text-[11px] rounded-lg",
  md: "h-11 w-11 text-sm rounded-xl",
  lg: "h-24 w-24 text-2xl rounded-2xl",
} as const;

/**
 * Foto de perfil de la persona o, si no tiene (o no carga), sus iniciales sobre
 * el degradado institucional.
 */
export function Avatar({
  nombre,
  fotoUrl,
  size = "md",
  className = "",
}: {
  nombre: string | null | undefined;
  fotoUrl?: string | null;
  size?: keyof typeof TAMANOS;
  className?: string;
}) {
  // Recuerda qué URL falló: si cambia la foto, se vuelve a intentar sola.
  const [urlFallida, setUrlFallida] = useState<string | null>(null);
  const base = `${TAMANOS[size]} flex-shrink-0 overflow-hidden ${className}`;

  if (fotoUrl && fotoUrl !== urlFallida) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- URL de Storage con token; next/image exigiría declarar el dominio
      <img
        src={fotoUrl}
        alt={nombre ? `Foto de ${nombre}` : "Foto de perfil"}
        className={`${base} object-cover bg-slate-100 dark:bg-slate-800`}
        onError={() => setUrlFallida(fotoUrl)}
        referrerPolicy="no-referrer"
      />
    );
  }

  return (
    <span
      aria-hidden
      className={`${base} flex items-center justify-center bg-gradient-to-br from-[#2b8ca8] to-[#1a4e70] font-bold tracking-wide text-white shadow-sm shadow-cyan-900/25 dark:from-cyan-400 dark:to-blue-400 dark:text-[var(--color-institutional-dark)]`}
    >
      {iniciales(nombre)}
    </span>
  );
}
