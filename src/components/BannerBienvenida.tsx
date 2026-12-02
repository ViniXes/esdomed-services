"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  claveBanner, DURACION_VISITA_MS, fechaNavidena, leerRecuerdo, recuerdoTras,
  visitaDelBanner, visitaDePrueba, type InvitadoNavideno, type RecuerdoBanner, type VisitaBanner,
} from "@/lib/navidad";
import { AdornosNavidenos, type EscenaNavidena } from "@/components/navidad/AdornosNavidenos";
import styles from "./BannerBienvenida.module.css";

// Hero compartido de los inicios. En diciembre lleva los adornos navideños y,
// cada vez que se abre, la visita de uno de los cinco personajes (ver
// "Banner de bienvenida" en lib/navidad.ts); el dibujo vive en AdornosNavidenos.

/** Cuánto espera el visitante desde que el banner queda a la vista. */
const ESPERA_VISITA_MS = 1_400;

/** Cómo queda la esquina mientras dura cada visita y al terminar. */
function escenasDe(visita: VisitaBanner): [EscenaNavidena, EscenaNavidena] | null {
  if (visita === "grinch") return ["robo", "robada"];
  if (visita === "devolucion") return ["devolucion", "espera"];
  if (visita === "jack") return ["regalo", "decorada"];
  return null; // Santa, Rodolfo y el muñeco solo se asoman.
}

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
  const [invitado, setInvitado] = useState<InvitadoNavideno | null>(null);

  useEffect(() => {
    let activo = true;
    let espera: number | undefined;
    let salida: number | undefined;
    let observador: IntersectionObserver | undefined;
    let enPantalla = false;
    let elegida: VisitaBanner | null = null;
    let iniciada = false;
    let terminada = false;
    const movimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
    const prueba = visitaDePrueba(
      window.location.search,
      process.env.NODE_ENV === "development" || esAdmin,
    );

    const visible = () => activo && enPantalla && document.visibilityState === "visible" && !movimiento.matches;

    const terminar = (visita: VisitaBanner) => {
      if (!activo || terminada) return;
      terminada = true;
      window.clearTimeout(salida);
      setInvitado(null);
      const escenas = escenasDe(visita);
      if (escenas) setEscena(escenas[1]);
    };

    const comenzar = () => {
      if (!visible() || iniciada || !elegida) return;
      iniciada = true;
      const visita = elegida;
      // Se anota al empezar: si la persona se va a media visita, la esfera que
      // se llevó el Grinch igual queda fuera hasta su próxima visita.
      if (!prueba && usuarioId) {
        try {
          window.localStorage.setItem(claveBanner(usuarioId), JSON.stringify(recuerdoTras(visita)));
        } catch {
          // Sin almacenamiento la visita igual se ve; solo no se recuerda.
        }
      }
      const escenas = escenasDe(visita);
      if (escenas) setEscena(escenas[0]);
      else setInvitado(visita as InvitadoNavideno);
      salida = window.setTimeout(() => terminar(visita), DURACION_VISITA_MS[visita === "devolucion" ? "grinch" : visita]);
    };

    const programar = () => {
      window.clearTimeout(espera);
      if (!elegida || iniciada || !visible()) return;
      espera = window.setTimeout(comenzar, prueba ? 500 : ESPERA_VISITA_MS);
    };

    const preferenciaCambiada = () => {
      // Si piden quitar el movimiento a media visita, se corta y queda como iba a quedar.
      if (movimiento.matches && iniciada && elegida) terminar(elegida);
      programar();
    };

    // Diferir el arranque mantiene iguales SSR e hidratación, y evita que el
    // montaje de prueba de React Strict Mode gaste la visita.
    const arranque = window.setTimeout(() => {
      const fecha = fechaNavidena();
      setNavidad(!!fecha || !!prueba);
      setInvitado(null);
      if (!fecha && !prueba) return;
      let recuerdo: RecuerdoBanner = { anterior: null, robada: false };
      if (!prueba && usuarioId) {
        try {
          recuerdo = leerRecuerdo(window.localStorage.getItem(claveBanner(usuarioId)));
        } catch {
          // Sin almacenamiento, cada visita es al azar y la esfera está en su sitio.
        }
      }
      // La esfera que se llevó el Grinch sigue fuera hasta su próxima visita. Sin
      // animaciones no hay visitas, así que se muestra en su sitio.
      setEscena(recuerdo.robada && !movimiento.matches ? "robada" : "espera");
      if (!banner.current || movimiento.matches || (!prueba && !usuarioId)) return;
      // La vista previa (?grinch=1, ?santa=1…) no lee ni modifica el recuerdo.
      elegida = prueba ?? visitaDelBanner(recuerdo, Math.random());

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
      {navidad && <AdornosNavidenos escena={escena} esferaRoja invitado={invitado} />}
    </Etiqueta>
  );
}
