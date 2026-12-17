import { useId, useState } from "react";
import { Loader2, MessageSquarePlus } from "lucide-react";
import { mensajeError } from "@/components/sis/api";
import { botonSecundario, inputCls } from "@/components/sis/ui";
import { fechaHoraRegistro } from "@/lib/sisFormato";
import { COMENTARIO_MAX, validarComentario, type Comentario } from "@/lib/certificacionesRnpn";

/** Lo que ESDOMED va anotando de una certificación ya archivada, lo más reciente arriba. */
export function Bitacora({ comentarios, onComentar }: {
  comentarios: Comentario[];
  /** Sin él solo se lee (una anulada conserva su bitácora). */
  onComentar?: (texto: string) => Promise<void>;
}) {
  const [texto, setTexto] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const id = useId();

  const agregar = async () => {
    const valido = validarComentario(texto);
    if (!valido.ok) {
      setError(valido.error);
      return;
    }
    setOcupado(true);
    setError("");
    try {
      await onComentar?.(valido.texto);
      setTexto("");
    } catch (e) {
      setError(mensajeError(e, "No se pudo guardar el comentario. Intenta de nuevo."));
    } finally {
      setOcupado(false);
    }
  };

  return (
    <section aria-labelledby={`${id}-titulo`}>
      <h3 id={`${id}-titulo`} className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        Bitácora
        {comentarios.length > 0 && <span className="font-normal tabular-nums text-slate-500 dark:text-slate-400"> ({comentarios.length})</span>}
      </h3>
      {onComentar && (
        <div className="mt-3">
          <textarea
            value={texto}
            onChange={(e) => { setTexto(e.target.value); if (error) setError(""); }}
            rows={2}
            maxLength={COMENTARIO_MAX}
            disabled={ocupado}
            placeholder="Escribe un comentario"
            aria-label="Comentario para la bitácora"
            aria-invalid={error ? true : undefined}
            className={`${inputCls} resize-none`}
          />
          {error && <p role="alert" className="mt-1.5 text-sm font-medium text-rose-700 dark:text-rose-300">{error}</p>}
          <div className="mt-2 flex justify-end">
            <button type="button" onClick={() => void agregar()} disabled={ocupado} className={botonSecundario}>
              {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <MessageSquarePlus size={15} aria-hidden="true" />}
              Agregar comentario
            </button>
          </div>
        </div>
      )}
      {comentarios.length > 0 && (
        <ul className="mt-3 space-y-2">
          {[...comentarios].reverse().map((c) => (
            <li key={`${c.en}-${c.porNombre}`} className="rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-700">
              <p className="whitespace-pre-line break-words text-slate-800 dark:text-slate-100">{c.texto}</p>
              <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">{c.porNombre} · {fechaHoraRegistro(c.en)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
