import { useId } from "react";
import { DESTINO_ANUNCIO_VIH, TEXTO_ANUNCIO_VIH, TITULO_ANUNCIO_VIH } from "@/lib/consultaExterna/anuncioVih";
import styles from "./AnuncioVih.module.css";

// Cómo se ve en la tarjeta del llamado la invitación del Día Mundial del VIH
// (la envía el speaker; ver lib/consultaExterna/anuncioVih.ts).
//
// El rojo del lazo es una excepción deliberada al design system (ahí rojo =
// error o fallecidos): es el símbolo universal de la respuesta al VIH.

/**
 * El lazo rojo se dibuja solo, de la punta izquierda, por la vuelta de arriba,
 * hasta la punta derecha; después late despacio mientras dura la invitación.
 */
function LazoRojo() {
  const id = useId();
  const rojo = "url(#" + id + "-rojo)";
  const brillo = "url(#" + id + "-brillo)";
  return (
    <div className={styles.lazo}>
      <span className={styles.halo} />
      <svg viewBox="0 0 100 150" fill="none" focusable="false" className={styles.dibujo}>
        <defs>
          <linearGradient id={id + "-rojo"} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#f2525e" /><stop offset=".55" stopColor="#d3243b" /><stop offset="1" stopColor="#97172a" />
          </linearGradient>
          <linearGradient id={id + "-brillo"} x1="0" y1="0" x2="1" y2="1">
            <stop stopColor="#ffd3d7" stopOpacity=".75" /><stop offset="1" stopColor="#ff8f99" stopOpacity=".15" />
          </linearGradient>
        </defs>
        {/* De la punta izquierda sube, cruza y da la vuelta por arriba. */}
        <g className={styles.trazoUno}>
          <path pathLength={1} d="M27 142L50 88C60 66 75 50 69.5 30C64 9 36 9 30.5 30" stroke={rojo} strokeWidth="15" />
          <path pathLength={1} d="M27 142L50 88C60 66 75 50 69.5 30C64 9 36 9 30.5 30" stroke={brillo} strokeWidth="3.5" />
        </g>
        {/* Baja por la izquierda de la vuelta y cruza por delante hasta la punta derecha. */}
        <g className={styles.trazoDos}>
          <path pathLength={1} d="M30.5 30C25 51 40 66 50 88L73 142" stroke={rojo} strokeWidth="15" />
          <path pathLength={1} d="M30.5 30C25 51 40 66 50 88L73 142" stroke={brillo} strokeWidth="3.5" />
        </g>
      </svg>
    </div>
  );
}

/** Lo que muestra la tarjeta del llamado mientras dura la invitación. */
export function AnuncioVih() {
  return (
    <>
      <LazoRojo />
      <p className="mt-[2vh] font-heading text-[clamp(2.5rem,5.6vw,7.5rem)] font-extrabold leading-[1.05] tracking-tight">
        {TITULO_ANUNCIO_VIH}
      </p>
      <p className="mt-[2.5vh] max-w-[26ch] text-[clamp(1.4rem,2.6vw,3.25rem)] font-semibold leading-snug text-cyan-50/90 [text-wrap:balance]">
        {TEXTO_ANUNCIO_VIH}
      </p>
      <div className="mt-[4vh] rounded-[1.2vw] bg-white/10 px-[2.5vw] py-[1.6vh]">
        <p className="text-[clamp(0.9rem,1.3vw,1.6rem)] font-semibold uppercase tracking-[0.25em] text-cyan-100/80">Acercarse a</p>
        <p className="font-heading text-[clamp(1.6rem,3.2vw,4rem)] font-bold leading-tight">{DESTINO_ANUNCIO_VIH}</p>
      </div>
    </>
  );
}
