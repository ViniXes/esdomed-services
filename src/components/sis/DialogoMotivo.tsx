"use client";

import { useId, useState } from "react";
import { Loader2, type LucideIcon } from "lucide-react";
import { MOTIVO_ANULACION_MAX, validarMotivoAnulacion } from "@/lib/usuariosSisDeshabilitados";
import { mensajeError } from "./api";
import { Dialogo, botonPeligro, botonSecundario, etiquetaCls, inputCls } from "./ui";

/** Anular o devolver un registro: pide el motivo, que queda a la vista. `onConfirmar` lanza si no se pudo. */
export function DialogoMotivo({ titulo, icono: Icono, boton, etiqueta = "Motivo", children, onConfirmar, onCerrar }: {
  titulo: string;
  icono: LucideIcon;
  boton: string;
  etiqueta?: string;
  /** De qué registro se trata. */
  children: React.ReactNode;
  onConfirmar: (motivo: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  const confirmar = async () => {
    const valido = validarMotivoAnulacion(motivo);
    if (!valido.ok) {
      setError(motivo.trim() ? "Explica un poco más el motivo." : "Escribe el motivo.");
      return;
    }
    setOcupado(true);
    setError("");
    try {
      await onConfirmar(valido.motivo);
    } catch (e) {
      setError(mensajeError(e));
      setOcupado(false);
    }
  };

  return (
    <Dialogo etiqueta={titulo} onCerrar={ocupado ? undefined : onCerrar} alineado="izquierda">
      <h2 className="font-heading text-lg font-bold text-slate-900 dark:text-slate-100">{titulo}</h2>
      <div className="mt-1 text-sm text-slate-600 dark:text-slate-300">{children}</div>

      <label htmlFor={id} className={`${etiquetaCls} mt-5`}>{etiqueta}</label>
      <textarea
        id={id}
        data-foco-inicial
        value={motivo}
        onChange={(e) => { setMotivo(e.target.value); if (error) setError(""); }}
        rows={3}
        maxLength={MOTIVO_ANULACION_MAX}
        disabled={ocupado}
        aria-invalid={error ? true : undefined}
        className={`${inputCls} resize-none`}
      />
      {error && <p role="alert" className="mt-2 text-sm font-medium text-rose-700 dark:text-rose-300">{error}</p>}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} disabled={ocupado} className={botonSecundario}>Cancelar</button>
        <button type="button" onClick={() => void confirmar()} disabled={ocupado} className={botonPeligro}>
          {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Icono size={15} aria-hidden="true" />}
          {boton}
        </button>
      </div>
    </Dialogo>
  );
}
