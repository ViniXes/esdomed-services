import { Merge } from "lucide-react";
import { botonSecundario } from "@/components/sis/ui";
import { fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import { avisoDeUnificacion, type ParUnificado } from "@/lib/unificacionesExpediente";

/**
 * Donde se consulta un paciente: si el expediente se descartó al unificarlo dice
 * cuál usar, y si es el que quedó, con cuáles está lo anterior. No pinta nada
 * para un expediente sin unificar.
 */
export function AvisoExpedienteUnificado({ expediente, unificaciones, onAbrir }: {
  expediente: string;
  unificaciones: ParUnificado[];
  onAbrir: (expediente: string) => void;
}) {
  const aviso = avisoDeUnificacion(expediente, unificaciones);
  if (!aviso) return null;
  const descartado = aviso.tipo === "descartado";
  const abrir = descartado ? [aviso.vigente] : aviso.descartados;
  return (
    <div
      role="status"
      className={`flex flex-col gap-3 rounded-2xl border px-4 py-3 text-sm sm:flex-row sm:items-center ${
        descartado
          ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
          : "border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
      }`}
    >
      <div className="flex min-w-0 flex-1 gap-2.5">
        <Merge size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {descartado ? (
          <p>
            <span className="font-semibold">El expediente {expediente} se unificó con {aviso.vigente}</span>
            {aviso.fechaUnificacion && ` (${fechaBajaTexto(aviso.fechaUnificacion)})`}. Usa el {aviso.vigente}.
          </p>
        ) : (
          <p>
            <span className="font-semibold">A este expediente se le unificó el {aviso.descartados.join(" y el ")}.</span>{" "}
            Lo registrado antes con ese número se consulta aparte.
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {abrir.map((e) => (
          <button key={e} type="button" onClick={() => onAbrir(e)} className={`${botonSecundario} bg-white tabular-nums dark:bg-slate-900`}>
            Ver {e}
          </button>
        ))}
      </div>
    </div>
  );
}
