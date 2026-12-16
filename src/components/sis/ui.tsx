"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { AlertTriangle, Check, X } from "lucide-react";

// Piezas comunes de las pantallas del SIS (solicitudes, usuarios deshabilitados
// e Inicio de DIMES). Mismo vocabulario que Trabajo Social de Consulta Externa.
// También las usa Trámites de personal (lista y ficha del empleado).

const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500";
const focoHero = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

export const tarjeta = "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";
/** En celular va a 16 px: con menos, iOS acerca la página al tocar el campo. */
export const inputCls =
  "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-cyan-500 focus:outline-none focus:ring-2 focus:ring-cyan-500/30 disabled:opacity-60 sm:text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:placeholder:text-slate-500";
export const etiquetaCls = "mb-1.5 block text-xs font-semibold text-slate-600 dark:text-slate-300";
/** Pregunta de un paso: más visible que la etiqueta de un campo. */
export const preguntaCls = "mb-2 block text-sm font-semibold text-slate-800 dark:text-slate-100";
export const botonPrimario =
  `inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 ${foco}`;
export const botonSecundario =
  `inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 ${foco}`;
// Los tres botones de texto comparten la forma y cada uno trae sus colores
// completos: añadir un color encima de otro no funciona (gana el que Tailwind
// escribe después en la hoja, no el que va después en la clase).
const botonTextoBase = `inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${foco}`;
export const botonTexto =
  `${botonTextoBase} text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800`;
/** Acción que anula o elimina, en una lista: gris en reposo y rojo al señalarla. */
export const botonTextoAnula =
  `${botonTextoBase} text-slate-600 hover:bg-rose-50 hover:text-rose-700 dark:text-slate-300 dark:hover:bg-rose-950/40 dark:hover:text-rose-300`;
/** La confirmación de esa acción: rojo desde el reposo. */
export const botonTextoPeligro =
  `${botonTextoBase} text-rose-700 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40`;
/** Acción que deshace o anula algo: rojo, como el resto de anulaciones del sistema. */
export const botonPeligro =
  `inline-flex items-center justify-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-rose-700 disabled:opacity-50 ${foco}`;
/** Botón principal sobre el encabezado institucional. */
export const botonHero =
  `inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-semibold text-cyan-800 shadow-sm transition-colors hover:bg-cyan-50 ${focoHero}`;
export const botonHeroSuave =
  `inline-flex items-center justify-center gap-1.5 rounded-xl bg-white/10 px-3 py-2 text-sm font-medium text-white ring-1 ring-white/25 transition-colors hover:bg-white/20 disabled:opacity-60 ${focoHero}`;
/** Entrada de un paso o un panel: sube apenas, sin rebote. */
export const entrada = "animate-[dialogo-panel-in_220ms_cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none";

/**
 * Encabezado institucional. `dato` es una línea de cifras bajo el título (no una
 * explicación de la pantalla); `children`, las acciones de la derecha; `pie`, el
 * recorrido de pasos o el cambio de bandeja.
 */
export function Hero({ icono: Icono, titulo, dato, children, pie }: {
  icono: LucideIcon; titulo: string; dato?: ReactNode; children?: ReactNode; pie?: ReactNode;
}) {
  return (
    // `overflow-clip` y no `hidden`: los círculos de adorno se salen del encabezado
    // y con `hidden` este se podía desplazar por dentro (un scrollIntoView lo movía).
    <section className="relative overflow-clip rounded-3xl bg-gradient-to-br from-[#0d2739] via-[#1a4e70] to-[#2b8ca8] px-5 py-5 shadow-lg shadow-cyan-950/15 md:px-7 md:py-6">
      <div className="absolute -right-10 -top-14 h-44 w-44 rounded-full border border-white/10" aria-hidden="true" />
      <div className="absolute bottom-[-5.5rem] right-16 h-40 w-40 rounded-full bg-white/5" aria-hidden="true" />
      <div className="relative">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 ring-1 ring-white/20 backdrop-blur-sm">
              <Icono size={24} className="text-white" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h1 className="font-heading text-xl font-bold text-white md:text-2xl">{titulo}</h1>
              {dato && <p className="mt-0.5 text-sm text-cyan-50/90">{dato}</p>}
            </div>
          </div>
          {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
        </div>
        {pie}
      </div>
    </section>
  );
}

/** Marca discreta sobre el encabezado: quien entra solo a consultar. */
export function MarcaHero({ icono: Icono, children }: { icono: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-cyan-50 ring-1 ring-white/20">
      <Icono size={13} aria-hidden="true" />
      {children}
    </span>
  );
}

/** Recorrido del asistente: dónde va y cuánto falta. Un paso ya hecho sirve para volver a él. */
export function Pasos({ pasos, actual, onIr }: { pasos: string[]; actual: number; onIr: (n: number) => void }) {
  return (
    <ol className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
      {pasos.map((nombre, i) => {
        const n = i + 1;
        const hecho = n < actual;
        const cls = `flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left transition-colors ${
          n === actual ? "bg-white/20 text-white ring-1 ring-white/25" : hecho ? `bg-white/10 text-cyan-50 hover:bg-white/20 ${focoHero}` : "text-cyan-100/75"
        }`;
        const contenido = (
          <>
            <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
              hecho ? "bg-emerald-400 text-emerald-950" : n === actual ? "bg-white text-blue-900" : "bg-white/15 text-white"
            }`}>
              {hecho ? <Check size={14} aria-hidden="true" /> : n}
            </span>
            <span className="text-xs font-semibold">{nombre}</span>
          </>
        );
        return (
          <li key={nombre} aria-current={n === actual ? "step" : undefined}>
            {hecho
              ? <button type="button" onClick={() => onIr(n)} aria-label={`Volver al paso ${n}: ${nombre}`} className={cls}>{contenido}</button>
              : <div className={cls}>{contenido}</div>}
          </li>
        );
      })}
    </ol>
  );
}

export interface OpcionSegmento<T extends string> {
  id: T;
  label: string;
  n?: number;
  /** Ámbar solo cuando el número es trabajo pendiente; si no, neutro. */
  pendiente?: boolean;
}

/** Cambio de bandeja sobre el encabezado institucional (usuarios / reposiciones). */
export function PestanasHero<T extends string>({ valor, onChange, opciones, etiqueta }: {
  valor: T; onChange: (v: T) => void; opciones: OpcionSegmento<T>[]; etiqueta: string;
}) {
  return (
    <div className="mt-5 flex w-full gap-1 rounded-2xl bg-slate-950/20 p-1 ring-1 ring-white/10 sm:inline-flex sm:w-auto" role="group" aria-label={etiqueta}>
      {opciones.map((o) => {
        const activo = valor === o.id;
        return (
          <button
            key={o.id}
            type="button"
            aria-pressed={activo}
            onClick={() => onChange(o.id)}
            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-3 py-2 text-[13px] font-semibold leading-tight transition-colors sm:flex-none sm:whitespace-nowrap sm:px-4 sm:text-sm ${focoHero} ${
              activo ? "bg-white text-blue-900 shadow-sm" : "text-cyan-50 hover:bg-white/10"
            }`}
          >
            {o.label}
            {o.n !== undefined && o.n > 0 && (
              <span className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none tabular-nums ${
                activo ? "bg-amber-100 text-amber-800" : "bg-amber-400 text-amber-950"
              }`}>
                {o.n}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Filtro de una lista por estado, con cuántas hay en cada uno. */
export function Segmentos<T extends string>({ valor, onChange, opciones, etiqueta }: {
  valor: T; onChange: (v: T) => void; opciones: OpcionSegmento<T>[]; etiqueta: string;
}) {
  return (
    <div className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className="inline-flex rounded-xl bg-slate-200/60 p-1 dark:bg-slate-800" role="group" aria-label={etiqueta}>
        {opciones.map((o) => {
          const activo = valor === o.id;
          return (
            <button
              key={o.id}
              type="button"
              aria-pressed={activo}
              onClick={() => onChange(o.id)}
              className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors ${foco} ${
                activo
                  ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {o.label}
              {o.n !== undefined && (
                <span className={`rounded-full px-1.5 py-0.5 text-[11px] leading-none tabular-nums ${
                  o.pendiente && o.n > 0
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                    : activo
                      ? "bg-slate-100 text-slate-600 dark:bg-slate-600 dark:text-slate-100"
                      : "text-slate-500 dark:text-slate-500"
                }`}>
                  {o.n}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Opción de un toque; el grupo que las contiene lleva `role="group"` y su etiqueta. */
export function Chip({ activo, onClick, children, disabled }: {
  activo: boolean; onClick: () => void; children: ReactNode; disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-left text-[13px] font-semibold transition-colors disabled:opacity-50 ${foco} ${
        activo
          ? "border-cyan-600 bg-cyan-600 text-white dark:border-cyan-500"
          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-slate-600"
      }`}
    >
      {children}
    </button>
  );
}

export type TonoPastilla = "pendiente" | "proceso" | "listo" | "exito" | "error" | "neutro";

const TONO_PASTILLA: Record<TonoPastilla, string> = {
  pendiente: "bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300",
  proceso: "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300",
  listo: "bg-cyan-50 text-cyan-800 dark:bg-cyan-950/50 dark:text-cyan-300",
  exito: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300",
  error: "bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300",
  neutro: "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300",
};

/** Estado de un registro. El color es del significado, nunca de adorno. */
export function Pastilla({ tono, children }: { tono: TonoPastilla; children: ReactNode }) {
  return (
    <span className={`inline-block shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${TONO_PASTILLA[tono]}`}>
      {children}
    </span>
  );
}

export function Aviso({ tipo, children }: { tipo: "error" | "exito" | "alerta"; children: ReactNode }) {
  const tono = {
    error: "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-200",
    exito: "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200",
    alerta: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200",
  }[tipo];
  const Icono = tipo === "exito" ? Check : AlertTriangle;
  return (
    <div role={tipo === "error" ? "alert" : "status"} className={`flex gap-2.5 rounded-xl border px-4 py-3 text-sm ${tono}`}>
      <Icono size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Vacio({ icono: Icono, titulo, detalle, children }: {
  icono: LucideIcon; titulo: string; detalle?: string; children?: ReactNode;
}) {
  return (
    <div className={`${tarjeta} px-6 py-12 text-center`}>
      <Icono size={28} className="mx-auto text-slate-300 dark:text-slate-600" aria-hidden="true" />
      <p className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">{titulo}</p>
      {detalle && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{detalle}</p>}
      {children && <div className="mt-4 flex justify-center">{children}</div>}
    </div>
  );
}

/** Filas en gris mientras llega la lista: ocupan el sitio de las de verdad. */
export function FilasCargando({ filas = 5, etiqueta = "Cargando…" }: { filas?: number; etiqueta?: string }) {
  return (
    <div className={`${tarjeta} divide-y divide-slate-100 dark:divide-slate-800`} role="status" aria-label={etiqueta}>
      {Array.from({ length: filas }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-4 py-4 motion-safe:animate-pulse">
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 rounded bg-slate-200 dark:bg-slate-800" style={{ width: `${46 - (i % 3) * 8}%` }} />
            <div className="h-3 rounded bg-slate-100 dark:bg-slate-800/60" style={{ width: `${68 - (i % 2) * 14}%` }} />
          </div>
          <div className="h-5 w-20 shrink-0 rounded-full bg-slate-100 dark:bg-slate-800/60" />
        </div>
      ))}
    </div>
  );
}

/** Un dato de la ficha: etiqueta pequeña y valor. */
export function Dato({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-500 dark:text-slate-400">{etiqueta}</dt>
      <dd className="mt-0.5 break-words text-sm font-medium text-slate-900 dark:text-slate-100">{children}</dd>
    </div>
  );
}

/**
 * Ficha de un registro en un diálogo nativo: atrapa el foco, Escape y el clic
 * afuera la cierran (salvo mientras guarda) y devuelve el foco a donde estaba.
 */
export function Ficha({ icono: Icono, titulo, detalle, ocupado = false, onCerrar, children, pie }: {
  icono: LucideIcon; titulo: string; detalle?: ReactNode; ocupado?: boolean; onCerrar: () => void; children: ReactNode; pie?: ReactNode;
}) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();

  useEffect(() => {
    const d = dialogo.current;
    const focoAnterior = document.activeElement;
    const desbordeAnterior = document.body.style.overflow;
    d?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      d?.close();
      document.body.style.overflow = desbordeAnterior;
      if (focoAnterior instanceof HTMLElement) focoAnterior.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialogo}
      aria-labelledby={idTitulo}
      aria-busy={ocupado}
      onCancel={(e) => { e.preventDefault(); if (!ocupado) onCerrar(); }}
      onClick={(e) => { if (e.target === e.currentTarget && !ocupado) onCerrar(); }}
      className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-2xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm open:flex dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
    >
      <header className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6 dark:border-slate-800">
        <div className="flex min-w-0 items-start gap-3">
          <div className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-blue-100 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300">
            <Icono size={21} aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 id={idTitulo} className="font-heading text-lg font-semibold leading-snug tracking-tight">{titulo}</h2>
            {detalle && <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">{detalle}</div>}
          </div>
        </div>
        <button
          type="button"
          onClick={onCerrar}
          disabled={ocupado}
          aria-label="Cerrar"
          className={`flex size-9 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-800 ${foco}`}
        >
          <X size={19} aria-hidden="true" />
        </button>
      </header>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
      {pie && (
        <footer className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 sm:px-6 dark:border-slate-800 dark:bg-slate-900/60">
          {pie}
        </footer>
      )}
    </dialog>
  );
}

/** Diálogo corto y centrado (en celular sube desde abajo). Escape lo cierra si se pasa `onCerrar`. */
export function Dialogo({ etiqueta, onCerrar, children, alineado = "centro" }: {
  etiqueta: string; onCerrar?: () => void; children: ReactNode; alineado?: "centro" | "izquierda";
}) {
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!onCerrar) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") onCerrar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [onCerrar]);

  // El foco entra al diálogo al abrirse y vuelve a donde estaba al cerrarse.
  useEffect(() => {
    const focoAnterior = document.activeElement;
    const primero = panel.current?.querySelector<HTMLElement>("[data-foco-inicial], textarea, input, button");
    primero?.focus();
    return () => { if (focoAnterior instanceof HTMLElement) focoAnterior.focus(); };
  }, []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={etiqueta}
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 backdrop-blur-[2px] animate-[dialogo-fondo-in_160ms_ease-out] motion-reduce:animate-none sm:items-center sm:p-4"
    >
      <div
        ref={panel}
        className={`w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl shadow-slate-950/20 dark:border-slate-700 dark:bg-slate-900 sm:rounded-3xl ${
          alineado === "centro" ? "text-center" : "text-left"
        } ${entrada}`}
      >
        {children}
      </div>
    </div>
  );
}
