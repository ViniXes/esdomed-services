"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import {
  claveNavidad, DURACION_VISITA_MS, fechaNavidena,
  sortearVisitaNavidena, visitaDePrueba, type VisitanteNavideno,
} from "@/lib/navidad";
import styles from "./BannerBienvenida.module.css";

type Escena = "espera" | "robo" | "robada" | "regalo" | "decorada";

const LUCES = Array.from({ length: 24 }, (_, i) => ({
  x: (i + 0.5) * 100 / 24,
  y: i % 2 === 0 ? 13 : 17,
}));
const RAMAS = [
  { x: 3, y: 5, angulo: 5, largo: 156 },
  { x: 5, y: 5, angulo: 21, largo: 128 },
  { x: 5, y: 5, angulo: 34, largo: 72 },
  { x: 4, y: 4, angulo: 55, largo: 50 },
];

function Pino({ derecha = false }: { derecha?: boolean }) {
  return (
    <svg className={derecha ? styles.pinoDerecho : styles.pino} viewBox="0 0 170 86" fill="none" focusable="false">
      {RAMAS.map(({ x, y, angulo, largo }, rama) => (
        <g key={rama} transform={"translate(" + x + " " + y + ") rotate(" + angulo + ")"}>
          <path d={"M0 0 Q" + largo / 2 + " 6 " + largo + " 0"} stroke="#8a8050" strokeWidth="1.3" />
          {Array.from({ length: 17 }, (_, i) => {
            const px = 8 + i * (largo - 14) / 17;
            const py = Math.sin(px / largo * Math.PI) * 3;
            return (
              <path
                key={i}
                d={"M" + px + " " + py + " l-17 -10 M" + px + " " + py + " l-14 13"}
                stroke={i % 3 === 0 ? "#98a56b" : i % 2 === 0 ? "#648452" : "#3d694c"}
                strokeWidth="1.25"
                strokeLinecap="round"
              />
            );
          })}
        </g>
      ))}
      <g fill="#e8c789" stroke="#ac874d" strokeWidth=".6">
        <circle cx="33" cy="28" r="3.4" /><circle cx="43" cy="34" r="3" /><circle cx="31" cy="39" r="2.8" />
      </g>
    </svg>
  );
}

function Esferas({ id, escena }: { id: string; escena: Escena }) {
  const esferaOro = escena === "robo" ? styles.esferaRobandose
    : escena === "regalo" ? styles.esferaReemplazandose
    : escena === "robada" || escena === "decorada" ? styles.esferaRobada : undefined;
  return (
    <svg className={styles.esferas} viewBox="0 0 86 172" fill="none" focusable="false">
      <defs>
        <radialGradient id={id + "-oro"} cx="32%" cy="25%" r="75%">
          <stop stopColor="#fff2c3" /><stop offset=".4" stopColor="#e5bf76" /><stop offset="1" stopColor="#9f6a2f" />
        </radialGradient>
        <radialGradient id={id + "-azul"} cx="30%" cy="24%" r="80%">
          <stop stopColor="#87adc1" /><stop offset=".42" stopColor="#33657c" /><stop offset="1" stopColor="#102b3d" />
        </radialGradient>
      </defs>
      <g className={esferaOro}>
        <path d="M30 0V29" stroke="#d8bf82" strokeWidth=".8" />
        <rect x="26.5" y="29" width="7" height="5" rx="1.4" fill="#d5b575" />
        <circle cx="30" cy="44" r="10.5" fill={"url(#" + id + "-oro)"} />
        <path d="M24 38q-3 3-2 6" stroke="#fff6da" strokeWidth="1.6" strokeLinecap="round" opacity=".65" />
      </g>
      {(escena === "regalo" || escena === "decorada") && (
        <g className={escena === "regalo" ? styles.esferaColgandose : undefined} data-adorno="calaverita">
          <path d="M30 0V29" stroke="#d8bf82" strokeWidth=".8" />
          <rect x="27" y="29" width="6" height="4" rx="1" fill="#d5b575" />
          <Calaverita />
        </g>
      )}
      <path d="M64 0V76" stroke="#d8bf82" strokeWidth=".8" />
      <rect x="61" y="76" width="6" height="4" rx="1" fill="#c7ae74" />
      <circle cx="64" cy="89" r="10" fill={"url(#" + id + "-azul)"} />
      <path d="M59 83q-2 2-2 5" stroke="#d5ebf0" strokeWidth="1.3" strokeLinecap="round" opacity=".45" />
    </svg>
  );
}

function Grinch({ id }: { id: string }) {
  return (
    <svg className={styles.grinch} viewBox="0 0 86 172" fill="none" focusable="false">
      <g className={styles.visitante}>
        {/* Abrigo y cuello de Santa. La silueta se queda en el margen decorativo. */}
        <path d="M48 93Q35 109 41 144L85 151V102L72 93Z" fill="#a92f38" />
        <path d="M48 96Q63 105 78 94" stroke="#f5eacf" strokeWidth="10" strokeLinecap="round" />
        <path d="M44 132Q63 139 84 134" stroke="#f5eacf" strokeWidth="7" />
        {/* Cara verde, mejillas y mechones. */}
        <path d="M44 42L36 48L42 52L34 58L41 62Q35 72 47 81Q57 96 68 83Q83 82 83 67L85 56L79 52L82 45L73 44Q62 36 44 42Z" fill="#8fbd3c" />
        <path d="M41 61Q43 78 55 81Q66 89 78 74" stroke="#5a8125" strokeWidth="1.3" strokeLinecap="round" />
        <g className={styles.mirada}>
          <path d="M43 55Q50 52 57 58Q51 65 45 61Z" fill="#ede3a1" />
          <path d="M62 58Q69 51 78 54Q77 62 68 62Z" fill="#ede3a1" />
          <ellipse cx="53" cy="58.5" rx="1.8" ry="3.2" fill="#6b2d20" />
          <ellipse cx="68" cy="58" rx="1.8" ry="3.2" fill="#6b2d20" />
          <path d="M42 50Q50 49 57 55M63 54Q71 47 79 49" stroke="#304c1f" strokeWidth="3" strokeLinecap="round" />
        </g>
        <path d="M57 64q4-4 8 0l-4 3Z" fill="#60892b" />
        <path d="M45 68Q55 82 75 65M44 66l-2 6M74 65l4 2" stroke="#385621" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M51 73Q61 78 69 71" stroke="#d4db8c" strokeWidth="1.3" strokeLinecap="round" />
        {/* Gorro doblado con pompón. */}
        <path d="M44 39Q48 15 65 12Q83 7 81 32L72 26Q64 24 59 39Z" fill="#bd3842" />
        <path d="M45 35Q61 30 78 38" stroke="#fff1d7" strokeWidth="9" strokeLinecap="round" />
        <circle cx="80" cy="32" r="6" fill="#fff1d7" />
        <path d="M53 26Q59 16 67 17" stroke="#db6470" strokeWidth="2" strokeLinecap="round" />
        {/* El brazo alcanza la misma esfera que cuelga en el banner. */}
        <g className={styles.brazo}>
          <path d="M76 105Q48 106 37 73" stroke="#ad303c" strokeWidth="13" strokeLinecap="round" />
          <path d="M37 76l-6-10" stroke="#fff1d7" strokeWidth="11" strokeLinecap="round" />
          <path d="M32 69Q24 65 24 56L23 47Q24 43 27 48L29 54L29 44Q30 41 32 45L34 54L35 48Q38 45 38 50L38 58Q39 63 34 68Z" fill="#8fbd3c" stroke="#5e842c" strokeWidth=".8" />
          <g className={styles.botin}>
            <rect x="26.5" y="29" width="7" height="5" rx="1.4" fill="#d5b575" />
            <circle cx="30" cy="44" r="10.5" fill={"url(#" + id + "-oro)"} />
            <path d="M24 38q-3 3-2 6" stroke="#fff6da" strokeWidth="1.6" strokeLinecap="round" opacity=".65" />
          </g>
        </g>
      </g>
    </svg>
  );
}

function Calaverita() {
  return (
    <g>
      <path d="M19.5 43a10.5 10.5 0 1 1 21 0q0 6-5 8v4H24v-4q-4.5-2-4.5-8Z" fill="#fff0d7" stroke="#c5ad87" strokeWidth=".7" />
      <path d="M22 39q2-4 6-4" stroke="#fffdf2" strokeWidth="1.5" strokeLinecap="round" />
      <ellipse cx="25.7" cy="43" rx="3" ry="3.4" fill="#253444" />
      <ellipse cx="34.3" cy="43" rx="3" ry="3.4" fill="#253444" />
      <path d="m30 47-1.6 2.5h3.2Z" fill="#253444" />
      <path d="M26 51v3m4-3v3m4-3v3" stroke="#7c756a" strokeWidth=".8" />
    </g>
  );
}

function Jack() {
  return (
    <svg className={styles.jack} viewBox="0 0 86 172" fill="none" focusable="false">
      <g className={styles.visitaJack}>
        <g className={styles.reverenciaJack}>
          {/* Piernas largas y abrigo estrecho del Santa de Halloween. */}
          <path d="m59 130-4 30-7 4m21-34 6 30 8 3" stroke="#253444" strokeWidth="4" strokeLinecap="round" />
          <path d="M51 77q12-6 25 0l7 43-7 23-11-10-12 9-8-21Z" fill="#b73140" />
          <path d="M63 81v43" stroke="#e6c59b" strokeWidth="1.1" />
          <path d="M48 119q16 6 32-1" stroke="#fff0d7" strokeWidth="6" />
          <path d="M49 108h30" stroke="#3a2935" strokeWidth="5" />
          <rect x="61" y="105.5" width="7" height="5" rx=".8" stroke="#d6b975" strokeWidth="1.5" />
          <path d="M63 63v14" stroke="#fff0d7" strokeWidth="4" />
          <path d="m51 76 12 6 13-6" stroke="#fff0d7" strokeWidth="7" strokeLinecap="round" />
          {/* Saco del que sale la nueva esfera. */}
          <path d="M79 100q-17 0-22 18-2 20 23 21 13-19 0-29Z" fill="#783247" stroke="#542f40" strokeWidth="1" />
          <path d="m72 109 11 2m-7-5 3 9" stroke="#ddbb82" strokeWidth="1.6" strokeLinecap="round" />
          <g className={styles.cabezaJack}>
            <path d="M47 43q-1-18 17-19 17 0 17 18 0 21-17 23Q47 63 47 43Z" fill="#fff0d7" stroke="#d4c7ad" strokeWidth=".8" />
            <ellipse cx="55.5" cy="42" rx="5.7" ry="6.8" fill="#24313e" />
            <ellipse cx="72" cy="41.5" rx="5.3" ry="6.5" fill="#24313e" />
            <path d="m63.5 47-2.5 4h4.5Z" fill="#34404a" />
            <path d="M50 52q13 16 27-1M53 53l-1 5m6-2-.5 5m6-4v5m5-6 1 4m4-7 2 4" stroke="#34404a" strokeWidth="1" strokeLinecap="round" />
            {/* Gorro caído de Santa. */}
            <path d="M48 30Q51 7 69 5q16-1 14 24l-10-9q-6-2-10 10Z" fill="#c33948" />
            <path d="M48 29q16-7 31 1" stroke="#fff0d7" strokeWidth="7" strokeLinecap="round" />
            <circle cx="82" cy="29" r="5" fill="#fff0d7" />
            <path d="M56 21q4-10 11-10" stroke="#e66d77" strokeWidth="1.6" strokeLinecap="round" />
          </g>
          <g className={styles.brazoJack}>
            <path d="M73 83Q55 74 36 55" stroke="#ba3544" strokeWidth="6" strokeLinecap="round" />
            <path d="m39 58-5-5" stroke="#fff0d7" strokeWidth="6" strokeLinecap="round" />
            <path d="m34 54-4-4-1-8m3 10 2-5 1-7m-1 12 5-6" stroke="#fff0d7" strokeWidth="1.7" strokeLinecap="round" />
            <g className={styles.adornoJack}>
              <path d="M30 29v5" stroke="#d8bf82" strokeWidth=".8" />
              <rect x="27" y="29" width="6" height="4" rx="1" fill="#d5b575" />
              <Calaverita />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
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
  const id = useId();
  const [navidad, setNavidad] = useState(false);
  const [escena, setEscena] = useState<Escena>("espera");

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
      setEscena("espera");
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
      {navidad && (
        <div className={styles.decoracion} aria-hidden="true">
          <Pino /><Pino derecha />
          <div className={styles.guirnalda}>
            <svg viewBox="0 0 1000 28" preserveAspectRatio="none" fill="none" focusable="false">
              <path d="M-25 7Q0 25 25 9T75 9T125 9T175 9T225 9T275 9T325 9T375 9T425 9T475 9T525 9T575 9T625 9T675 9T725 9T775 9T825 9T875 9T925 9T975 9T1025 9" stroke="#c7b782" strokeOpacity=".65" strokeWidth=".8" vectorEffect="non-scaling-stroke" />
            </svg>
            {LUCES.map((luz, i) => <span key={i} className={styles.luz} style={{ left: luz.x + "%", top: luz.y }} />)}
          </div>
          <span className={styles.estrellaUno}>✦</span>
          <span className={styles.estrellaDos}>✦</span>
          <div className={styles.margen}>
            <Esferas id={id} escena={escena} />
            {escena === "robo" && <Grinch id={id} />}
            {escena === "regalo" && <Jack />}
          </div>
        </div>
      )}
    </Etiqueta>
  );
}
