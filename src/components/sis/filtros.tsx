"use client";

import { useState } from "react";
import { Download, Loader2, RefreshCw, Search, X } from "lucide-react";
import { DateField } from "@/components/ui/DateField";
import type { PeriodoUnificaciones, RangoFechas } from "@/lib/unificacionesExpediente";
import { Segmentos, botonSecundario, inputCls } from "./ui";

// Filtros de un registro con fechas (unificaciones, certificaciones RNPN):
// período, búsqueda, Excel y actualizar.

const PERIODOS: { id: PeriodoUnificaciones; label: string }[] = [
  { id: "30d", label: "Últimos 30 días" },
  { id: "anio", label: "Este año" },
  { id: "todas", label: "Todas" },
  { id: "rango", label: "Elegir fechas" },
];

const aFecha = (iso: string) => new Date(`${iso}T00:00:00`);

export function FiltroPeriodo({ periodo, onPeriodo, elegido, onElegir, minimo, hoy }: {
  periodo: PeriodoUnificaciones;
  onPeriodo: (p: PeriodoUnificaciones) => void;
  /** Las fechas de "Elegir fechas". */
  elegido: RangoFechas;
  onElegir: (r: RangoFechas) => void;
  minimo: string;
  hoy: string;
}) {
  const anio = Number(hoy.slice(0, 4));
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Segmentos valor={periodo} onChange={onPeriodo} opciones={PERIODOS} etiqueta="Período" />
      {periodo === "rango" && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40">
            <DateField
              value={elegido.desde}
              onChange={(desde) => { if (desde) onElegir({ ...elegido, desde }); }}
              ariaLabel="Desde"
              minDate={aFecha(minimo)}
              maxDate={aFecha(elegido.hasta)}
              toYear={anio}
            />
          </div>
          <span className="text-sm text-slate-500 dark:text-slate-400">a</span>
          <div className="w-40">
            <DateField
              value={elegido.hasta}
              onChange={(hasta) => { if (hasta) onElegir({ ...elegido, hasta }); }}
              ariaLabel="Hasta"
              minDate={aFecha(elegido.desde)}
              maxDate={aFecha(hoy)}
              toYear={anio}
            />
          </div>
        </div>
      )}
    </div>
  );
}

export function Buscador({ valor, onChange, etiqueta }: { valor: string; onChange: (texto: string) => void; etiqueta: string }) {
  return (
    <div className="relative flex-1">
      <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
      <input
        type="search"
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        placeholder={etiqueta}
        aria-label={etiqueta}
        autoComplete="off"
        className={`${inputCls} pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden`}
      />
      {valor && (
        <button
          type="button"
          onClick={() => onChange("")}
          aria-label="Borrar la búsqueda"
          className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-cyan-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
        >
          <X size={15} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function BotonActualizar({ cargando, onClick, className = "" }: { cargando: boolean; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={cargando} className={`${botonSecundario} ${className}`}>
      <RefreshCw size={14} className={cargando ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
      Actualizar
    </button>
  );
}

/** Baja a Excel lo que se está viendo. `preparar` arma las filas al tocarlo, no en cada render. */
export function BotonExcel({ vacio, preparar, onError, className = "" }: {
  vacio: boolean;
  preparar: () => { filas: Record<string, string>[]; anchos: number[]; hoja: string; archivo: string };
  onError: (mensaje: string) => void;
  className?: string;
}) {
  const [exportando, setExportando] = useState(false);
  const exportar = async () => {
    setExportando(true);
    onError("");
    try {
      const XLSX = await import("xlsx");
      const { filas, anchos, hoja, archivo } = preparar();
      const pagina = XLSX.utils.json_to_sheet(filas);
      pagina["!cols"] = anchos.map((wch) => ({ wch }));
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, pagina, hoja);
      XLSX.writeFile(libro, `${archivo}.xlsx`);
    } catch {
      onError("No se pudo generar el archivo de Excel.");
    } finally {
      setExportando(false);
    }
  };
  return (
    <button type="button" onClick={() => void exportar()} disabled={exportando || vacio} className={`${botonSecundario} ${className}`}>
      {exportando ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
      Excel
    </button>
  );
}
