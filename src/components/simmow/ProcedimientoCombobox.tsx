"use client";

import { useRef, useState } from "react";
import {
  buscarCIE9,
  buscarCIE9PorCodigo,
  cargarCIE9,
  nivelCIE9,
  type EntradaCIE9,
} from "@/lib/cie9";

interface Props {
  codigo: string;
  texto: string;
  onChange: (codigo: string, texto: string) => void;
  codigoClassName?: string;
  textoClassName?: string;
}

/**
 * Casillas "Código" + descripción de una operación (como en SIMMOW), con el catálogo CIE-9-MC
 * del MINSAL (2024) como fuente. Escribir el código y salir de la casilla trae su descripción;
 * escribir en la descripción busca por palabras. Un código que no está en el catálogo se
 * respeta (no se borra nada) pero se avisa. Las categorías y secciones (`47`, `47.0`) se
 * marcan: lo que se codifica es la subcategoría más específica.
 */
export function ProcedimientoCombobox({ codigo, texto, onChange, codigoClassName, textoClassName }: Props) {
  const [catalogo, setCatalogo] = useState<EntradaCIE9[]>([]);
  const [resultados, setResultados] = useState<EntradaCIE9[]>([]);
  const [abierto, setAbierto] = useState(false);
  const [cargando, setCargando] = useState(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const cargar = async () => {
    if (catalogo.length) return catalogo;
    setCargando(true);
    const data = await cargarCIE9();
    setCatalogo(data);
    setCargando(false);
    return data;
  };

  // Aviso del código escrito (solo cuando ya se cargó el catálogo, es decir, tras tocar la casilla).
  const entrada = codigo.trim() && catalogo.length ? buscarCIE9PorCodigo(catalogo, codigo) : undefined;
  let aviso = "";
  if (codigo.trim() && catalogo.length) {
    if (!entrada) aviso = "Código no está en el catálogo CIE-9-MC del MINSAL";
    else if (nivelCIE9(entrada.code) !== "subcategoria" && nivelCIE9(entrada.code) !== "compuesto")
      aviso = "Es una categoría general: use la subcategoría más específica";
  }

  const elegir = (e: EntradaCIE9) => {
    onChange(e.code, e.description);
    setAbierto(false);
    setResultados([]);
  };

  const alSalirDelCodigo = async () => {
    const c = codigo.trim();
    if (!c) return;
    const data = await cargar();
    const e = buscarCIE9PorCodigo(data, c);
    // Se normaliza el código a como lo imprime el MINSAL y se completa la descripción vacía.
    if (e) onChange(e.code, texto.trim() ? texto : e.description);
  };

  const alEscribirTexto = (valor: string) => {
    onChange(codigo, valor);
    setAbierto(true);
    cargar().then((data) => {
      clearTimeout(debounce.current);
      debounce.current = setTimeout(() => {
        setResultados(valor.trim().length >= 3 ? buscarCIE9(data, valor, 25) : []);
      }, 180);
    });
  };

  return (
    <>
      <input
        className={codigoClassName}
        value={codigo}
        title={aviso || undefined}
        style={aviso ? { outline: "2px solid #d97706" } : undefined}
        onChange={(ev) => onChange(ev.target.value, texto)}
        onFocus={() => void cargar()}
        onBlur={alSalirDelCodigo}
      />
      &nbsp;&nbsp;
      <span style={{ position: "relative", display: "inline-block", verticalAlign: "top" }}>
        <textarea
          className={textoClassName}
          value={texto}
          onChange={(ev) => alEscribirTexto(ev.target.value)}
          onFocus={() => void cargar()}
          onBlur={() => setTimeout(() => setAbierto(false), 150)}
          onKeyDown={(ev) => {
            if (ev.key === "Escape") setAbierto(false);
          }}
        />
        {abierto && texto.trim().length >= 3 && (
          <div
            style={{
              position: "absolute",
              zIndex: 50,
              left: 0,
              top: "100%",
              background: "#ffffff",
              color: "#000000",
              border: "1px solid #777",
              maxHeight: 220,
              overflowY: "auto",
              minWidth: 420,
              fontSize: "8pt",
              fontFamily: "Arial, Tahoma, Verdana, Helvetica, sans-serif",
              boxShadow: "0 4px 10px rgba(0,0,0,0.3)",
            }}
          >
            {cargando ? (
              <div style={{ padding: "4px 6px", color: "#666" }}>Cargando catálogo CIE-9...</div>
            ) : resultados.length === 0 ? (
              <div style={{ padding: "4px 6px", color: "#666", fontStyle: "italic" }}>
                Sin coincidencias — puede escribir el código directamente en la casilla anterior.
              </div>
            ) : (
              resultados.map((r) => (
                <div
                  key={r.code}
                  onMouseDown={() => elegir(r)}
                  style={{ padding: "3px 6px", cursor: "pointer", borderBottom: "1px solid #eee" }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = "#e0e8ff";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = "";
                  }}
                >
                  <b>{r.code}</b> {r.description}
                </div>
              ))
            )}
          </div>
        )}
      </span>
      {aviso && <span style={{ color: "#b45309", fontSize: "7.5pt" }}>&nbsp;{aviso}</span>}
    </>
  );
}
