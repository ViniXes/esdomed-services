"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { fechaNavidena } from "@/lib/navidad";
import styles from "./GorroNavideno.module.css";

const sinSuscripcion = () => () => {};

// Diciembre en El Salvador. En el servidor siempre es falso, para que la
// hidratación coincida; el gorro aparece al montar en el navegador.
export function useEsNavidad() {
  return useSyncExternalStore(sinSuscripcion, () => fechaNavidena() !== null, () => false);
}

/**
 * En diciembre le pone un gorro de Santa a la foto o las iniciales que envuelve.
 * Va encima, sin ocupar espacio: el resto del año solo pinta lo que recibe.
 */
export function GorroNavideno({ children }: { children: ReactNode }) {
  const navidad = useEsNavidad();
  return (
    <span className={styles.marco}>
      {children}
      {navidad && (
        <svg className={styles.gorro} viewBox="0 0 28 22" fill="none" aria-hidden="true" focusable="false">
          <path d="M5 15C5 8 9 3 14.5 3C19.5 3 23 6 24.5 10.5C22 8.8 20 8.6 18.3 9.4C19.6 11 20.2 13 20.2 15Z" fill="#c33948" />
          <path d="M8.6 10Q10.4 6 14 5.4" stroke="#e66d77" strokeWidth="1.1" strokeLinecap="round" />
          <rect x="2.8" y="13.6" width="19.6" height="5.6" rx="2.8" fill="#fff1d7" stroke="#dcc59c" strokeWidth=".7" />
          <circle cx="24.6" cy="11" r="2.7" fill="#fff1d7" stroke="#dcc59c" strokeWidth=".7" />
        </svg>
      )}
    </span>
  );
}
