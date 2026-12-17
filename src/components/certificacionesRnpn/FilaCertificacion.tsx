import { Pastilla, type TonoPastilla } from "@/components/sis/ui";
import { fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import {
  DIAS_SIN_CONFIRMAR, NOMBRE_ESTADO_CERTIFICACION, diasEntre, nombreCertificacion, type Certificacion, type EstadoCertificacion,
} from "@/lib/certificacionesRnpn";

export const TONO_ESTADO: Record<EstadoCertificacion, TonoPastilla> = {
  entregada: "pendiente",
  archivada: "exito",
  no_recibida: "error",
  anulada: "neutro",
};

const secundario = "text-xs text-slate-500 dark:text-slate-400";

/**
 * Una certificación en una lista. Solo muestra: el nombre abre la ficha, donde
 * están el recorrido y lo que se puede hacer. El contenedor lleva `@container`:
 * con sitio va en columnas y en celular, apilada.
 */
export function FilaCertificacion({ certificacion: c, hoy, onAbrir, marca, children }: {
  certificacion: Certificacion;
  hoy: string;
  onAbrir: () => void;
  /** Casilla para elegirla, si la lista se confirma en lote. */
  marca?: React.ReactNode;
  /** Última columna: los atajos de una pendiente. Sin ellos va el estado. */
  children?: React.ReactNode;
}) {
  const anulada = c.estado === "anulada";
  const dias = c.estado === "entregada" ? diasEntre(c.fechaEntrega, hoy) : 0;
  return (
    <li className="flex gap-3 px-4 py-3.5">
      {marca}
      <div className="grid min-w-0 flex-1 gap-x-6 gap-y-2 @3xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,0.9fr)_14.5rem]">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onAbrir}
            className={`block break-words rounded text-left text-sm font-semibold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 ${
              anulada ? "text-slate-500 line-through decoration-slate-400 dark:text-slate-400" : "text-slate-900 dark:text-slate-100"
            }`}
          >
            {c.paciente}
          </button>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-slate-600 dark:text-slate-300">
            Exp. {c.expediente}
            {c.fallecido && <Pastilla tono="error">Fallecido</Pastilla>}
          </p>
        </div>

        <div className="min-w-0 text-sm text-slate-700 dark:text-slate-200">
          <p className="break-words">{nombreCertificacion(c)}</p>
          {c.numero && <p className={`${secundario} break-words tabular-nums`}>N.º {c.numero}</p>}
          {c.observacion && <p className={`${secundario} break-words`}>{c.observacion}</p>}
        </div>

        <div className="min-w-0 text-sm text-slate-700 dark:text-slate-200">
          <p>Entregada el {fechaBajaTexto(c.fechaEntrega)}</p>
          <p className={`${secundario} break-words`}>{c.entregadaPorNombre}</p>
          {dias >= DIAS_SIN_CONFIRMAR && (
            <p className="text-xs font-semibold text-amber-700 dark:text-amber-400">Hace {dias} días, sin confirmar</p>
          )}
        </div>

        {children ? (
          // Apilada, los botones van al final: primero se lee el motivo.
          <div className="order-last -ml-2 flex flex-wrap items-start gap-1 @3xl:order-none @3xl:ml-0 @3xl:justify-end">{children}</div>
        ) : (
          <div className="min-w-0">
            <Pastilla tono={TONO_ESTADO[c.estado]}>{NOMBRE_ESTADO_CERTIFICACION[c.estado]}</Pastilla>
            {c.ubicacion && !anulada && <p className={`${secundario} mt-1`}>Carpeta {c.ubicacion.carpeta}</p>}
            {c.recibidaPorNombre && !anulada && <p className={`${secundario} break-words`}>Recibió {c.recibidaPorNombre}</p>}
            {c.comentarios.length > 0 && (
              <p className={secundario}>{c.comentarios.length === 1 ? "1 comentario" : `${c.comentarios.length} comentarios`}</p>
            )}
          </div>
        )}

        {c.motivo && (
          <p className="break-words text-sm text-slate-700 @3xl:col-span-full dark:text-slate-200">
            <span className="font-semibold">Motivo:</span> {c.motivo}
          </p>
        )}
      </div>
    </li>
  );
}
