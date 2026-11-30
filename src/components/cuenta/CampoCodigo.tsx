"use client";

import { limpiarCodigo } from "@/lib/segundoFactor";

/**
 * Casilla del código de 6 dígitos de la app de autenticación. Acepta lo que
 * se pegue con espacios ("123 456") y deja solo los dígitos; en el celular
 * abre el teclado numérico y ofrece el código del portapapeles/SMS.
 */
export function CampoCodigo({
  id,
  valor,
  onChange,
  etiqueta = "Código de 6 dígitos",
  autoFocus = false,
  grande = false,
}: {
  id: string;
  valor: string;
  onChange: (v: string) => void;
  etiqueta?: string;
  autoFocus?: boolean;
  grande?: boolean;
}) {
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-medium text-slate-500 mb-1.5">{etiqueta}</label>
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={7}
        autoFocus={autoFocus}
        value={valor}
        onChange={(e) => onChange(limpiarCodigo(e.target.value))}
        placeholder="000000"
        className={`w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-600 font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-cyan-600 ${
          grande ? "py-3 text-center text-2xl tracking-[0.5em]" : "py-2 text-base tracking-[0.3em]"
        }`}
      />
    </div>
  );
}
