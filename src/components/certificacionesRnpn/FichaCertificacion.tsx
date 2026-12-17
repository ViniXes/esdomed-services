import Link from "next/link";
import { Ban, CircleCheckBig, FileBadge, FileX2, Pencil, Send } from "lucide-react";
import { Dato, Ficha, Pastilla, botonPrimario, botonSecundario } from "@/components/sis/ui";
import { RUTA_ENTREGAR_CERTIFICACIONES, puedeCertificacion, type AccionCertificacion } from "@/lib/accesoCertificacionesRnpn";
import { fechaHoraRegistro } from "@/lib/sisFormato";
import { fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import {
  NOMBRE_ACCION_HISTORIAL, NOMBRE_ESTADO_CERTIFICACION, conservarHasta, nombreCertificacion, type Certificacion,
} from "@/lib/certificacionesRnpn";
import { Bitacora } from "./Bitacora";
import { TONO_ESTADO } from "./FilaCertificacion";

/** Lo que se confirma en un diálogo. Corregir no: abre el asistente. */
export type AccionEnDialogo = "recibir" | "no_recibida" | "anular";

export const rutaCorregir = (id: string): string => `${RUTA_ENTREGAR_CERTIFICACIONES}?corregir=${encodeURIComponent(id)}`;

/** Todo lo de una certificación: datos, dónde quedó, recorrido y lo que puede hacer quien la abre. */
export function FichaCertificacion({ certificacion: c, rol, onAccion, onComentar, onCerrar }: {
  certificacion: Certificacion;
  rol: string | undefined;
  onAccion: (accion: AccionEnDialogo) => void;
  /** Guarda un comentario en la bitácora; lanza si no se pudo. */
  onComentar: (texto: string) => Promise<void>;
  onCerrar: () => void;
}) {
  const puede = (accion: AccionCertificacion) => puedeCertificacion(accion, rol, c.estado);
  const hayAcciones = (["recibir", "no_recibida", "corregir", "anular"] as const).some(puede);
  return (
    <Ficha
      icono={FileBadge}
      titulo={nombreCertificacion(c)}
      detalle={<Pastilla tono={TONO_ESTADO[c.estado]}>{NOMBRE_ESTADO_CERTIFICACION[c.estado]}</Pastilla>}
      onCerrar={onCerrar}
      pie={hayAcciones ? (
        <>
          {puede("anular") && (
            <button type="button" onClick={() => onAccion("anular")} className={botonSecundario}>
              <Ban size={15} aria-hidden="true" />Anular
            </button>
          )}
          {puede("no_recibida") && (
            <button type="button" onClick={() => onAccion("no_recibida")} className={botonSecundario}>
              <FileX2 size={15} aria-hidden="true" />No recibida
            </button>
          )}
          {puede("corregir") && (
            <Link prefetch={false} href={rutaCorregir(c.id)} className={c.estado === "no_recibida" ? botonPrimario : botonSecundario}>
              {c.estado === "no_recibida"
                ? <><Send size={15} aria-hidden="true" />Entregar de nuevo</>
                : <><Pencil size={15} aria-hidden="true" />Corregir</>}
            </Link>
          )}
          {puede("recibir") && (
            <button type="button" onClick={() => onAccion("recibir")} className={botonPrimario}>
              <CircleCheckBig size={15} aria-hidden="true" />Confirmar recibido
            </button>
          )}
        </>
      ) : undefined}
    >
      <dl className="grid gap-4 sm:grid-cols-2">
        <Dato etiqueta="Paciente">{c.paciente}</Dato>
        <Dato etiqueta="Expediente">
          <span className="mr-2 tabular-nums">{c.expediente}</span>
          {c.fallecido && <Pastilla tono="error">Fallecido</Pastilla>}
        </Dato>
        {c.numero && <Dato etiqueta="Número de la certificación">{c.numero}</Dato>}
        <Dato etiqueta="Fecha de entrega">{fechaBajaTexto(c.fechaEntrega)}</Dato>
        <Dato etiqueta="Entregó">{c.entregadaPorNombre || "—"}</Dato>
        {c.recibidaPorNombre && <Dato etiqueta="Recibió">{c.recibidaPorNombre}</Dato>}
        {c.observacion && <Dato etiqueta="Observación">{c.observacion}</Dato>}
        {c.motivo && <Dato etiqueta={c.estado === "anulada" ? "Motivo de la anulación" : "Por qué no se recibió"}>{c.motivo}</Dato>}
      </dl>

      {c.ubicacion && c.estado === "archivada" && (
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/50">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Dónde está</p>
          <dl className="mt-3 grid gap-4 sm:grid-cols-2">
            <Dato etiqueta="Archivero">{c.ubicacion.archivero}, gaveta {c.ubicacion.gaveta}</Dato>
            <Dato etiqueta="Carpeta">{c.ubicacion.carpeta}</Dato>
            <Dato etiqueta="Activo fijo"><span className="tabular-nums">{c.ubicacion.activoFijo}</span></Dato>
            <Dato etiqueta="Se conserva hasta">{fechaBajaTexto(conservarHasta(c.fechaEntrega))}</Dato>
          </dl>
        </div>
      )}

      <section>
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Recorrido</h3>
        <ol className="mt-3 space-y-3 border-l border-slate-200 pl-4 dark:border-slate-700">
          {c.historial.map((h, i) => (
            <li key={i} className="text-sm">
              <p className="font-medium text-slate-900 dark:text-slate-100">{NOMBRE_ACCION_HISTORIAL[h.accion] ?? h.accion}</p>
              <p className="text-xs tabular-nums text-slate-500 dark:text-slate-400">{h.porNombre} · {fechaHoraRegistro(h.en)}</p>
              {h.detalle && <p className="mt-0.5 break-words text-slate-700 dark:text-slate-200">{h.detalle}</p>}
            </li>
          ))}
        </ol>
      </section>

      {/* Al final: crece con los años y no debe tapar lo demás. */}
      {(puede("comentar") || c.comentarios.length > 0) && (
        <Bitacora comentarios={c.comentarios} onComentar={puede("comentar") ? onComentar : undefined} />
      )}
    </Ficha>
  );
}
