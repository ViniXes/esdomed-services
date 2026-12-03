"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { ChevronRight, Download, Loader2, Paperclip, RefreshCw, Search, Trash2, X } from "lucide-react";
import type { FiltroEstado } from "@/lib/solicitudesSisBandeja";
import { tamanoArchivo } from "@/lib/solicitudesSisBandeja";
import { fechaHoraRegistro } from "@/lib/sisFormato";
import {
  Chip, Segmentos, botonSecundario, botonTexto, botonTextoAnula, botonTextoPeligro, etiquetaCls, inputCls, type OpcionSegmento,
} from "./ui";

// Lo que comparten las dos bandejas de Solicitudes SIS (usuarios nuevos y
// reposiciones de firma): el filtro por estado con la búsqueda, la fila de la
// lista y el respaldo privado de la llave.

/** El respaldo de una llave pesa a lo más esto (lo mismo que exige la API). */
export const MAX_LLAVE_BYTES = 5 * 1024 * 1024;

/**
 * Estado y búsqueda de una bandeja. Quien busca a una persona no sabe en qué
 * estado va su solicitud: al empezar a escribir se pasa a "Todas" y al borrar
 * vuelve a donde estaba, salvo que mientras tanto haya elegido un estado a mano.
 */
export function useFiltroBandeja<E extends string>(inicial: FiltroEstado<E>) {
  const [filtro, setFiltro] = useState<FiltroEstado<E>>(inicial);
  const [busqueda, setBusqueda] = useState("");
  const antesDeBuscar = useRef<FiltroEstado<E> | null>(null);

  const buscar = (texto: string) => {
    const habia = busqueda.trim() !== "";
    const hay = texto.trim() !== "";
    if (hay && !habia) {
      antesDeBuscar.current = filtro;
      setFiltro("todas");
    } else if (!hay && habia && antesDeBuscar.current !== null) {
      setFiltro(antesDeBuscar.current);
      antesDeBuscar.current = null;
    }
    setBusqueda(texto);
  };

  const elegir = (nuevo: FiltroEstado<E>) => {
    antesDeBuscar.current = null;
    setFiltro(nuevo);
  };

  return { filtro, busqueda, buscar, elegir };
}

/** Filtro por estado, búsqueda y las acciones de la lista (actualizar, exportar). */
export function BarraBandeja<E extends string>({
  opciones, filtro, onFiltro, busqueda, onBuscar, textoBuscar, cargando, onActualizar, children,
}: {
  opciones: OpcionSegmento<FiltroEstado<E>>[];
  filtro: FiltroEstado<E>;
  onFiltro: (f: FiltroEstado<E>) => void;
  busqueda: string;
  onBuscar: (texto: string) => void;
  /** Por qué se puede buscar: es el texto del campo vacío y su nombre accesible. */
  textoBuscar: string;
  cargando: boolean;
  onActualizar: () => void;
  /** Acciones propias de la bandeja (exportar). */
  children?: ReactNode;
}) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 max-w-full">
          <Segmentos etiqueta="Estado de las solicitudes" valor={filtro} onChange={onFiltro} opciones={opciones} />
        </div>
        <div className="flex items-center gap-2">
          {children}
          <button type="button" onClick={onActualizar} disabled={cargando} className={botonSecundario}>
            <RefreshCw size={14} className={cargando ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
            Actualizar
          </button>
        </div>
      </div>
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input
          type="search"
          value={busqueda}
          onChange={(e) => onBuscar(e.target.value)}
          placeholder={textoBuscar}
          aria-label={textoBuscar}
          autoComplete="off"
          className={`${inputCls} pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden`}
        />
        {busqueda && (
          <button
            type="button"
            onClick={() => onBuscar("")}
            aria-label="Borrar la búsqueda"
            className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-cyan-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
          >
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

/** Una solicitud en la lista: abre su ficha. */
export function FilaBandeja({ titulo, marcas, lineas, fecha, extra, onAbrir }: {
  titulo: string;
  /** Estado y otras pastillas, junto al nombre. */
  marcas?: ReactNode;
  /** Renglones bajo el nombre: el primero más legible, el resto de apoyo. */
  lineas: string[];
  /** Cuándo se pidió. */
  fecha: string;
  /** Dato corto a la derecha, bajo la fecha (el usuario asignado). */
  extra?: string;
  onAbrir: () => void;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onAbrir}
        className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-cyan-500 dark:hover:bg-slate-800/50 dark:focus-visible:bg-slate-800/50"
      >
        <div className="min-w-0 flex-1 sm:flex sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{titulo}</span>
              {marcas}
            </div>
            {lineas.map((linea, i) => (
              <p
                key={i}
                className={i === 0
                  ? "mt-1 text-sm text-slate-600 dark:text-slate-300"
                  : "mt-0.5 break-words text-xs text-slate-500 dark:text-slate-400"}
              >
                {linea}
              </p>
            ))}
          </div>
          <div className="mt-1.5 flex shrink-0 flex-wrap gap-x-3 text-xs text-slate-500 sm:mt-0.5 sm:block sm:text-right dark:text-slate-400">
            <p className="tabular-nums">{fecha}</p>
            {extra && <p className="font-medium text-slate-700 sm:mt-1 dark:text-slate-200">{extra}</p>}
          </div>
        </div>
        <ChevronRight size={16} className="shrink-0 text-slate-300 dark:text-slate-600" aria-hidden="true" />
      </button>
    </li>
  );
}

/** El estado de una solicitud, para elegir de un toque. */
export function ElegirEstado<E extends string>({ estados, etiquetas, valor, onChange, disabled }: {
  estados: readonly E[]; etiquetas: Record<E, string>; valor: E; onChange: (e: E) => void; disabled?: boolean;
}) {
  const id = useId();
  return (
    <div>
      <p className={etiquetaCls} id={id}>Estado</p>
      <div className="flex flex-wrap gap-2" role="group" aria-labelledby={id}>
        {estados.map((e) => (
          <Chip key={e} activo={valor === e} disabled={disabled} onClick={() => onChange(e)}>{etiquetas[e]}</Chip>
        ))}
      </div>
    </div>
  );
}

export interface RespaldoGuardado {
  nombre?: string | null;
  tamano?: number | null;
  subidoPor?: string | null;
  subidoEn?: string | null;
}

/**
 * Respaldo privado de una llave SIS: el archivo ya guardado (descargar, eliminar
 * con confirmación en el mismo sitio) y el que se va a adjuntar al guardar.
 */
export function RespaldoLlave({ guardado, elegido, onElegir, habilitado, motivoBloqueo, ocupado, onDescargar, onEliminar }: {
  guardado: RespaldoGuardado;
  elegido: File | null;
  onElegir: (archivo: File | null) => void;
  /** Se puede adjuntar: la solicitud ya está en el estado que lo permite. */
  habilitado: boolean;
  /** Por qué todavía no se puede adjuntar. */
  motivoBloqueo: string;
  ocupado: boolean;
  onDescargar: () => void;
  onEliminar: () => void;
}) {
  const [confirmando, setConfirmando] = useState(false);
  const [error, setError] = useState("");
  const campo = useRef<HTMLInputElement>(null);
  const peso = tamanoArchivo(guardado.tamano);

  const elegir = (archivo: File | null) => {
    if (archivo && (archivo.size === 0 || archivo.size > MAX_LLAVE_BYTES)) {
      setError("El archivo debe pesar menos de 5 MB.");
      onElegir(null);
      if (campo.current) campo.current.value = "";
      return;
    }
    setError("");
    onElegir(archivo);
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/40">
      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Respaldo de llave SIS</p>
      <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Privado: solo lo abre quien gestiona el SIS.</p>

      {guardado.nombre && (
        <div className="mt-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 dark:border-slate-700 dark:bg-slate-900">
          {confirmando ? (
            <div className="flex flex-wrap items-center justify-between gap-2" role="alertdialog" aria-label="Eliminar el respaldo">
              <p className="text-sm font-medium text-rose-700 dark:text-rose-300">¿Eliminar este respaldo? No se puede deshacer.</p>
              <span className="flex gap-1">
                <button type="button" onClick={() => setConfirmando(false)} disabled={ocupado} className={botonTexto}>Conservar</button>
                <button type="button" onClick={onEliminar} disabled={ocupado} className={botonTextoPeligro}>
                  {ocupado ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <Trash2 size={13} aria-hidden="true" />}
                  Eliminar
                </button>
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{guardado.nombre}</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {[peso, guardado.subidoPor, guardado.subidoEn ? fechaHoraRegistro(guardado.subidoEn) : ""].filter(Boolean).join(" · ")}
                </p>
              </div>
              <span className="flex gap-1">
                <button type="button" onClick={onDescargar} disabled={ocupado} className={botonTexto}>
                  <Download size={13} aria-hidden="true" />Descargar
                </button>
                <button type="button" onClick={() => setConfirmando(true)} disabled={ocupado} className={botonTextoAnula}>
                  <Trash2 size={13} aria-hidden="true" />Eliminar
                </button>
              </span>
            </div>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => campo.current?.click()} disabled={!habilitado || ocupado} className={`${botonSecundario} bg-white dark:bg-slate-900`}>
          <Paperclip size={14} aria-hidden="true" />
          {guardado.nombre ? "Reemplazar llave" : "Adjuntar llave"}
        </button>
        <input
          ref={campo}
          type="file"
          className="sr-only"
          tabIndex={-1}
          aria-label={guardado.nombre ? "Reemplazar llave SIS" : "Adjuntar llave SIS"}
          disabled={!habilitado || ocupado}
          onChange={(e) => elegir(e.target.files?.[0] ?? null)}
        />
        {elegido && (
          <span className="inline-flex min-w-0 items-center gap-1 rounded-lg bg-cyan-50 py-1 pl-2.5 pr-1 text-xs font-medium text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-200">
            <span className="truncate">{elegido.name} · {tamanoArchivo(elegido.size)}</span>
            <button
              type="button"
              onClick={() => { elegir(null); if (campo.current) campo.current.value = ""; }}
              aria-label="Quitar el archivo elegido"
              className="flex size-6 shrink-0 items-center justify-center rounded-md hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-cyan-500 dark:hover:bg-cyan-900/60"
            >
              <X size={13} aria-hidden="true" />
            </button>
          </span>
        )}
      </div>
      {!habilitado && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{motivoBloqueo}</p>}
      {elegido && habilitado && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Se adjunta al guardar.</p>}
      {error && <p role="alert" className="mt-2 text-xs font-medium text-rose-700 dark:text-rose-300">{error}</p>}
    </div>
  );
}
