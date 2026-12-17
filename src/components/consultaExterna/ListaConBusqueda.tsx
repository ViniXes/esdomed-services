"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, X } from "lucide-react";
import { clave, filtrarOpciones } from "@/lib/consultaExterna/citasProgramadas";

// Lista cerrada con búsqueda: se escribe para filtrar (sugiere primero la más
// parecida, "car" → Carlos) y la flecha despliega la lista completa. Solo se
// puede elegir una opción de la lista: lo escrito que no calza se descarta.
// La usan Citas 2027 y la solicitud pública de usuario SIS.

const esTactil = () => window.matchMedia("(pointer: coarse)").matches;

/** En celular va a 16 px: con menos, iOS acerca la página al tocar el campo. */
const ENTRADA =
  "w-full rounded-xl border border-slate-300 bg-white py-2 pl-3 text-base text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 disabled:text-slate-500 sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800";

export interface OpcionLista {
  valor: string;
  etiqueta: string;
  detalle?: string;
  /** Otras palabras con las que también se encuentra; no se muestran. */
  buscar?: string;
}

interface Props {
  id: string;
  opciones: OpcionLista[];
  valor: string;
  onChange: (valor: string) => void;
  placeholder?: string;
  disabled?: boolean;
  /** Texto de la opción vacía ("Todas"); sin él, no se ofrece y la X limpia. */
  textoVacio?: string;
  className?: string;
  /** Clases de la casilla, en vez de las de siempre (para igualarla a las demás del formulario). */
  entradaCls?: string;
  invalido?: boolean;
  descritoPor?: string;
}

export function ListaConBusqueda({ id, opciones, valor, onChange, placeholder, disabled, textoVacio, className, entradaCls = ENTRADA, invalido, descritoPor }: Props) {
  const seleccionada = opciones.find((o) => o.valor === valor);
  const [texto, setTexto] = useState<string | null>(null); // null = muestra la seleccionada
  const [abierta, setAbierta] = useState(false);
  const [todas, setTodas] = useState(false); // abierta con la flecha: sin filtrar
  const [activa, setActiva] = useState(0);
  const raiz = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listaRef = useRef<HTMLUListElement>(null);

  const conVacio = useMemo(
    () => (textoVacio ? [{ valor: "", etiqueta: textoVacio }, ...opciones] : opciones),
    [opciones, textoVacio],
  );
  const visibles = useMemo(
    () => (todas || texto === null ? conVacio : filtrarOpciones(opciones, texto)),
    [todas, texto, conVacio, opciones],
  );

  // En celular el teclado tapa media pantalla: la casilla sube para que la lista
  // quepa entre ella y el teclado.
  useEffect(() => {
    if (!abierta || !esTactil()) return;
    const t = window.setTimeout(() => raiz.current?.scrollIntoView({ block: "start", behavior: "smooth" }), 250);
    return () => window.clearTimeout(t);
  }, [abierta]);

  /** Marca una opción y la trae a la vista moviendo solo la lista, nunca la página. */
  const marcar = (i: number) => {
    setActiva(i);
    requestAnimationFrame(() => {
      const lista = listaRef.current;
      const opcion = lista?.children[i];
      if (!lista || !(opcion instanceof HTMLElement)) return;
      const fin = opcion.offsetTop + opcion.offsetHeight;
      if (opcion.offsetTop < lista.scrollTop) lista.scrollTop = opcion.offsetTop;
      else if (fin > lista.scrollTop + lista.clientHeight) lista.scrollTop = fin - lista.clientHeight;
    });
  };

  /** Despliega la lista; si muestra todas, parte de la elegida. */
  const abrir = () => {
    if (abierta) return;
    setAbierta(true);
    if (texto === null) marcar(Math.max(0, conVacio.findIndex((o) => o.valor === valor)));
  };

  const elegir = (o: OpcionLista) => {
    onChange(o.valor);
    setTexto(null);
    setAbierta(false);
    setTodas(false);
    // Ya elegida, en celular el teclado estorba. Después de pintar, para que al
    // salir de la casilla no quede pendiente lo que se había escrito.
    if (esTactil()) requestAnimationFrame(() => inputRef.current?.blur());
  };

  const cerrar = () => {
    // Si lo escrito es una opción (o calza con una sola), se toma; si no, se descarta.
    if (texto !== null) {
      const exacta = opciones.find((o) => clave(o.etiqueta) === clave(texto));
      const unica = texto.trim() ? filtrarOpciones(opciones, texto) : [];
      if (exacta) onChange(exacta.valor);
      else if (unica.length === 1) onChange(unica[0].valor);
      else if (!texto.trim() && textoVacio !== undefined) onChange("");
    }
    setTexto(null);
    setAbierta(false);
    setTodas(false);
  };

  const mostrado = texto ?? (seleccionada?.etiqueta ?? (valor === "" && textoVacio ? textoVacio : ""));

  return (
    <div ref={raiz} className={`relative scroll-mt-20 ${className ?? ""}`}>
      <input
        id={id}
        ref={inputRef}
        role="combobox"
        aria-expanded={abierta}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={abierta && visibles[activa] ? `${id}-op-${activa}` : undefined}
        aria-invalid={invalido || undefined}
        aria-describedby={descritoPor}
        autoComplete="off"
        disabled={disabled}
        placeholder={placeholder ?? "Escriba para buscar…"}
        value={mostrado}
        onChange={(e) => {
          setTexto(e.target.value);
          setTodas(false);
          setAbierta(true);
          setActiva(0);
        }}
        onFocus={(e) => {
          e.target.select();
          abrir();
        }}
        onClick={abrir}
        onBlur={() => setTimeout(cerrar, 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!abierta) abrir();
            else marcar(Math.min(activa + 1, visibles.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            marcar(Math.max(activa - 1, 0));
          } else if (e.key === "Enter") {
            if (abierta && visibles[activa]) {
              e.preventDefault();
              elegir(visibles[activa]);
            }
          } else if (e.key === "Escape") {
            setTexto(null);
            setAbierta(false);
          }
        }}
        className={`${entradaCls} ${valor ? "pr-16 pointer-coarse:pr-20" : "pr-10"} text-ellipsis`}
      />
      <div className="absolute inset-y-0 right-1 flex items-center gap-0.5">
        {valor && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Limpiar"
            className="rounded p-1 text-slate-400 hover:text-slate-600 pointer-coarse:p-2.5"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChange("");
              setTexto(null);
            }}
          >
            <X size={14} />
          </button>
        )}
        <button
          type="button"
          tabIndex={-1}
          aria-label="Ver la lista"
          disabled={disabled}
          className="rounded p-1 text-slate-500 hover:text-slate-700 disabled:opacity-40 pointer-coarse:p-2.5"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (abierta && texto === null) {
              setAbierta(false);
              setTodas(false);
            } else {
              setTodas(true);
              setTexto(null);
              setAbierta(true);
              marcar(Math.max(0, conVacio.findIndex((o) => o.valor === valor)));
              inputRef.current?.focus();
            }
          }}
        >
          <ChevronDown size={16} />
        </button>
      </div>
      {abierta && !disabled && (
        <ul
          ref={listaRef}
          id={`${id}-lista`}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full min-w-[16rem] overflow-y-auto overscroll-contain rounded-xl border border-slate-200 bg-white py-1 text-sm shadow-lg dark:border-slate-700 dark:bg-slate-900"
        >
          {visibles.length === 0 ? (
            <li className="px-3 py-2 text-slate-500">Sin coincidencias</li>
          ) : (
            visibles.map((o, i) => (
              <li
                key={o.valor || "__vacio"}
                id={`${id}-op-${i}`}
                role="option"
                aria-selected={o.valor === valor}
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActiva(i)}
                onClick={() => elegir(o)}
                className={`cursor-pointer px-3 py-1.5 pointer-coarse:py-2.5 ${
                  i === activa ? "bg-blue-50 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200" : "text-slate-700 dark:text-slate-200"
                } ${o.valor === valor ? "font-semibold" : ""}`}
              >
                {o.etiqueta}
                {o.detalle && <span className="block text-xs text-slate-500 dark:text-slate-400">{o.detalle}</span>}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}
