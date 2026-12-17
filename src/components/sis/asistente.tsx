"use client";

import { useId } from "react";
import { Pencil } from "lucide-react";
import { DateField } from "@/components/ui/DateField";
import { Chip, botonTexto, preguntaCls } from "./ui";

// Piezas de los asistentes de registro (solicitar un usuario SIS, reportar una
// baja del SIS, reportar una unificación de expedientes): título y contexto de
// cada paso, las opciones de un toque, la pregunta de fecha y los bloques del
// resumen.

/** "2026-12-03" → "jueves 3 de diciembre de 2026": leída así se nota un día equivocado. */
export function fechaLarga(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-SV", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="font-heading text-xl font-bold text-slate-900 md:text-2xl dark:text-slate-100">{children}</h2>;
}

/** Una opción de un grupo (`role="radiogroup"`) en tarjeta: se ve entera y se elige de un toque. */
export function OpcionRadio({ grupo, valor, activo, onElegir, children }: {
  /** Nombre del grupo: las flechas del teclado pasan de una opción a otra. */
  grupo: string;
  valor: string;
  activo: boolean;
  onElegir: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-500 ${
        activo
          ? "border-blue-300 bg-blue-50 text-blue-900 shadow-sm shadow-blue-950/5 dark:border-blue-700 dark:bg-blue-950/35 dark:text-blue-100"
          : "border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-800 dark:hover:bg-blue-950/20"
      }`}
    >
      <input type="radio" name={grupo} value={valor} checked={activo} onChange={onElegir} className="sr-only" />
      <span
        aria-hidden="true"
        className={`flex size-[1.125rem] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
          activo ? "border-blue-600 dark:border-blue-300" : "border-slate-300 dark:border-slate-600"
        }`}
      >
        {activo && <span className="size-2 rounded-full bg-blue-600 dark:bg-blue-300" />}
      </span>
      {children}
    </label>
  );
}

/** Una fecha del paso: atajos de un toque y el calendario para cualquier otro día. */
export function PreguntaFecha({ etiqueta, valor, onChange, atajos, minimo, maximo }: {
  etiqueta: string;
  valor: string;
  onChange: (fecha: string) => void;
  atajos: { texto: string; fecha: string }[];
  /** Límites YYYY-MM-DD del calendario: los mismos que valida el servidor. */
  minimo: string;
  maximo: string;
}) {
  const id = useId();
  return (
    <div>
      <p id={id} className={preguntaCls}>{etiqueta}</p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby={id}>
        {atajos.map((a) => (
          <Chip key={a.texto} activo={valor === a.fecha} onClick={() => onChange(a.fecha)}>{a.texto}</Chip>
        ))}
        <div className="w-52">
          <DateField
            value={valor}
            onChange={onChange}
            ariaLabel={etiqueta}
            placeholder="Otra fecha"
            fromYear={Number(minimo.slice(0, 4))}
            toYear={Number(maximo.slice(0, 4))}
            minDate={new Date(`${minimo}T00:00:00`)}
            maxDate={new Date(`${maximo}T00:00:00`)}
          />
        </div>
      </div>
      {/* Leída con su día de la semana se nota una fecha equivocada. */}
      {valor && <p className="mt-2 text-sm text-slate-600 first-letter:uppercase dark:text-slate-300">{fechaLarga(valor)}</p>}
    </div>
  );
}

/** De quién se está hablando, bajo la pregunta de los pasos que siguen al nombre. */
export function Contexto({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{children}</p>;
}

/** Bloque del resumen, con la salida para corregirlo en su paso. */
export function Parte({ titulo, onEditar, children }: { titulo: string; onEditar: () => void; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-800 dark:text-blue-300">{titulo}</p>
        <button type="button" onClick={onEditar} className={botonTexto}><Pencil size={12} aria-hidden="true" />Cambiar</button>
      </div>
      {children}
    </div>
  );
}
