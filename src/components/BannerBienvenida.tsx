"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  anotarVisita, claveNavidad, claveVisitante, DURACION_VISITA_MS, fechaNavidena,
  sortearVisitaNavidena, visitaAnotada, visitaDePrueba, type VisitanteNavideno,
} from "@/lib/navidad";
import { AdornosNavidenos, type EscenaNavidena } from "@/components/navidad/AdornosNavidenos";
import styles from "./BannerBienvenida.module.css";

// Hero compartido de los inicios. En diciembre lleva los adornos navideños y, con
// suerte, la visita del día (el Grinch o Jack); el dibujo vive en AdornosNavidenos.

export function BannerBienvenida({
  usuarioId,
  esAdmin = false,
  children,
  as: Etiqueta = "div",
}: {
  usuarioId?: string;
  esAdmin?: boolean;
  children: ReactNode;
  as?: "div" | "header";
}) {
  const banner = useRef<HTMLDivElement>(null);
  const [navidad, setNavidad] = useState(false);
  const [escena, setEscena] = useState<EscenaNavidena>("espera");

  useEffect(() => {
    let activo = true;
    let espera: number | undefined;
    let salida: number | undefined;
    let observador: IntersectionObserver | undefined;
    let enPantalla = false;
    let elegida: VisitanteNavideno | null = null;
    let iniciada = false;
    const movimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
    const prueba = visitaDePrueba(
      window.location.search,
      process.env.NODE_ENV === "development" || esAdmin,
    );

    const visible = () => activo && enPantalla && document.visibilityState === "visible" && !movimiento.matches;

    const comenzar = () => {
      if (!visible() || iniciada || !usuarioId || !elegida) return;
      if (!prueba) {
        const fecha = fechaNavidena();
        const clave = claveNavidad(usuarioId);
        // Volver a comprobar al comenzar evita repetirlo si otra pestaña ya lo vio.
        try {
          if (!fecha || window.localStorage.getItem(clave) === fecha) return;
          window.localStorage.setItem(clave, fecha);
          window.localStorage.setItem(claveVisitante(usuarioId), anotarVisita(fecha, elegida));
        } catch {
          // Si el navegador bloquea el almacenamiento, conservar solo los adornos.
          return;
        }
      }
      iniciada = true;
      setEscena(elegida === "jack" ? "regalo" : "robo");
      salida = window.setTimeout(() => {
        if (activo) setEscena(elegida === "jack" ? "decorada" : "robada");
      }, DURACION_VISITA_MS[elegida]);
    };

    const programar = () => {
      window.clearTimeout(espera);
      if (!elegida || iniciada || !visible()) return;
      espera = window.setTimeout(() => {
        // El candado coordina la aparición entre pestañas del mismo navegador.
        if (!prueba && navigator.locks) {
          void navigator.locks.request(claveNavidad(usuarioId!), comenzar).catch(() => {});
        } else {
          comenzar();
        }
      }, prueba ? 500 : 6_000 + Math.floor(Math.random() * 12_000));
    };

    const preferenciaCambiada = () => {
      if (movimiento.matches && iniciada) {
        window.clearTimeout(salida);
        setEscena(elegida === "jack" ? "decorada" : "robada");
      }
      programar();
    };

    // Diferir el arranque mantiene iguales SSR/hidratación y evita consumir
    // el sorteo durante el montaje de comprobación de React Strict Mode.
    const arranque = window.setTimeout(() => {
      const fecha = fechaNavidena();
      setNavidad(!!fecha || !!prueba);
      let inicial: EscenaNavidena = "espera";
      if (!prueba && fecha && usuarioId) {
        // Lo que dejó la visita de hoy sigue ahí al volver a entrar.
        try {
          const previa = visitaAnotada(window.localStorage.getItem(claveVisitante(usuarioId)), fecha);
          if (previa) inicial = previa === "jack" ? "decorada" : "robada";
        } catch {
          // Sin almacenamiento, el banner muestra los adornos completos.
        }
      }
      setEscena(inicial);
      if (!usuarioId || movimiento.matches || !banner.current) return;
      // La vista previa no lee ni modifica el sorteo ni la visita diaria.
      elegida = prueba;
      if (!prueba) {
        if (!fecha) return;
        const clave = claveNavidad(usuarioId);
        try {
          const ultimo = window.localStorage.getItem(clave);
          const intento = window.sessionStorage.getItem(clave);
          if (ultimo === fecha || intento === fecha) return;
          elegida = sortearVisitaNavidena(fecha, ultimo, intento, Math.random());
          // Se guarda también el sorteo fallido: navegar o recargar no da otro boleto.
          window.sessionStorage.setItem(clave, fecha);
        } catch {
          return;
        }
      }
      if (!elegida) return;

      observador = new IntersectionObserver(([entrada]) => {
        enPantalla = entrada.isIntersecting;
        programar();
      }, { threshold: 0.5 });
      observador.observe(banner.current);
      document.addEventListener("visibilitychange", programar);
      movimiento.addEventListener("change", preferenciaCambiada);
    }, 0);

    return () => {
      activo = false;
      window.clearTimeout(arranque);
      window.clearTimeout(espera);
      window.clearTimeout(salida);
      observador?.disconnect();
      document.removeEventListener("visibilitychange", programar);
      movimiento.removeEventListener("change", preferenciaCambiada);
    };
  }, [usuarioId, esAdmin]);

  return (
    <Etiqueta
      ref={banner}
      className={"relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-[#0d2739] via-[#1a4e70] to-[#2b8ca8] px-5 py-6 text-white shadow-lg shadow-cyan-950/15 md:px-7 md:py-7 " + styles.banner + (navidad ? " " + styles.navidad : "")}
      data-navidad={navidad ? "activa" : undefined}
      data-escena-navidad={navidad ? escena : undefined}
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-12 -top-16 h-48 w-48 rounded-full border-[22px] border-white/10" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-24 h-40 w-40 rounded-full bg-teal-300/10 blur-2xl" />
      <div className={styles.contenido}>{children}</div>
      {navidad && <AdornosNavidenos escena={escena} />}
    </Etiqueta>
  );
}
