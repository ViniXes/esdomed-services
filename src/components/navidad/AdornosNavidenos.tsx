import { useId } from "react";
import styles from "./AdornosNavidenos.module.css";

// Los adornos de diciembre: una guirnalda de pino que abraza la esquina superior
// derecha, un hilo de luces que se desvanece hacia la izquierda y dos esferas que
// cuelgan de la guirnalda, más los visitantes (el Grinch y Jack). Los llevan el
// banner de bienvenida y la tarjeta del llamado en las pantallas de Consulta Externa.
//
// Se dibujan encima de su contenedor (que debe ser `relative`), sin ocuparle
// espacio. El tamaño lo decide el contenedor con dos variables CSS: --adorno-u
// (cuánto mide una unidad del dibujo) y --adorno-hilo-u (lo mismo para el hilo);
// sin ellas, 1px.

/**
 * Qué se ve en la esquina: todo en su sitio (`espera`); el Grinch llevándose la
 * esfera dorada (`robo`), el hilo vacío que deja (`robada`) y el Grinch
 * colgándola de vuelta (`devolucion`, solo en la pantalla de llamados); Jack
 * colgando una calaverita en su lugar (`regalo`) y la calaverita ya colgada
 * (`decorada`).
 */
export type EscenaNavidena = "espera" | "robo" | "robada" | "devolucion" | "regalo" | "decorada";

// ── Guirnalda de pino ────────────────────────────────────────────────────────
// Abraza la esquina superior derecha: corre por el borde de arriba, dobla con la
// esquina y baja por el borde derecho. Todo cabe en el relleno que el contenedor
// ya tiene, así que no le quita espacio al contenido.
// Unidades del viewBox (170 × 104); x = 170 es el borde derecho del contenedor.
const RECTA = 124;
const RADIO = 28;
const BAJADA = 66;
const ARCO = RADIO * Math.PI / 2;
const LARGO = RECTA + ARCO + BAJADA;

function espina(d: number) {
  if (d <= RECTA) return { x: 16 + d, y: 2.5, tx: 1, ty: 0, nx: 0, ny: 1 };
  if (d <= RECTA + ARCO) {
    const a = (d - RECTA) / RADIO;
    return {
      x: 140 + RADIO * Math.sin(a), y: 30.5 - RADIO * Math.cos(a),
      tx: Math.cos(a), ty: Math.sin(a), nx: -Math.sin(a), ny: Math.cos(a),
    };
  }
  return { x: 168, y: 30.5 + d - RECTA - ARCO, tx: 0, ty: 1, nx: -1, ny: 0 };
}

// Azar con semilla: la guirnalda sale igual en cada carga y en cada equipo.
function sembrar(semilla: number) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const suave = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
const r1 = (v: number) => Math.round(v * 10) / 10;

// Cuatro capas de agujas, de la sombra a la escarcha. Las ramas crecen desde la
// esquina hacia las dos puntas, así que las agujas se inclinan alejándose de ella;
// la guirnalda es más llena en la esquina y se afina hacia las puntas.
const AGUJAS = (() => {
  const azar = sembrar(2026);
  const capas = [
    { color: "#134a48", ancho: 1.9, largo: 16.5, cada: 1.3, d: "" },
    { color: "#2a7a62", ancho: 1.5, largo: 14, cada: 2, d: "" },
    { color: "#4fa07e", ancho: 1.2, largo: 10.5, cada: 0.8, d: "" },
    { color: "#bfe3cf", ancho: 0.9, largo: 6, cada: 0.22, d: "" },
  ];
  const medio = RECTA + ARCO / 2;
  const aguja = (capa: { d: string }, d: number, grados: number, largo: number, fondo: number) => {
    const p = espina(d);
    const sentido = Math.max(-1, Math.min(1, (d - medio) / 18));
    const inclinacion = grados * Math.PI / 180;
    const dx = p.nx * Math.cos(inclinacion) + p.tx * sentido * Math.sin(inclinacion);
    const dy = p.ny * Math.cos(inclinacion) + p.ty * sentido * Math.sin(inclinacion);
    const escala = largo / (Math.hypot(dx, dy) || 1);
    capa.d += "M" + r1(p.x + p.nx * fondo) + " " + r1(p.y + p.ny * fondo) + "l" + r1(dx * escala) + " " + r1(dy * escala);
  };
  const lleno = (d: number) =>
    (0.3 + 0.7 * suave(d / 28)) * (0.3 + 0.7 * suave((LARGO - d) / 24))
    * (1 + 0.28 * Math.exp(-(((d - medio) / 58) ** 2)));
  for (let d = 1; d < LARGO; d += 2.2) {
    for (const capa of capas) {
      const cuantas = Math.floor(capa.cada) + (azar() < capa.cada % 1 ? 1 : 0);
      for (let i = 0; i < cuantas; i++) {
        aguja(capa, d + (azar() - 0.5) * 2.2, 12 + 52 * azar(), capa.largo * lleno(d) * (0.65 + 0.6 * azar()), -1.5 + 3.5 * azar());
      }
    }
  }
  // Ramitas que sobresalen: rompen el borde parejo para que no parezca un fleco.
  for (let d = 20; d < LARGO - 14; d += 21 + 10 * azar()) {
    for (let i = 0; i < 5; i++) {
      aguja(capas[i % 2 ? 1 : 2], d + (i - 2) * 1.1, 4 + i * 13 + 6 * azar(), (15 + 5 * azar()) * lleno(d), 1.5);
    }
  }
  return capas;
})();

const dentro = (d: number, hondo: number) => {
  const p = espina(d);
  return { x: r1(p.x + p.nx * hondo), y: r1(p.y + p.ny * hondo) };
};
// De la punta de la rama a la esquina y hacia abajo: en ese orden corre la ola del aviso.
const LUCES = [22, 47, 73, 98, 121, 152, 181, 205, 226].map((d, i) => dentro(d, 7 + (i % 2) * 3));
const BAYAS = [36, 112, 196].map((d) => dentro(d, 9.5));
// Solo algunas luces titilan, cada grupo a su ritmo.
const TITILEO = [styles.titilaUno, undefined, styles.titilaDos, undefined, styles.titilaTres, undefined];
const PASO_AVISO_MS = 70;

function Guirnalda({ id, aviso }: { id: string; aviso: boolean }) {
  return (
    <>
      <svg className={styles.guirnalda} viewBox="0 0 170 104" fill="none" focusable="false">
        {AGUJAS.map((capa) => (
          <path key={capa.color} d={capa.d} stroke={capa.color} strokeWidth={capa.ancho} strokeLinecap="round" />
        ))}
        {BAYAS.map((b, i) => (
          <g key={i} fill={"url(#" + id + "-baya)"}>
            <circle cx={b.x} cy={b.y} r="2.3" />
            <circle cx={b.x + 3.5} cy={b.y + 1.5} r="1.9" />
            <circle cx={b.x + 1.2} cy={b.y + 3.6} r="1.7" />
          </g>
        ))}
      </svg>
      {/* Lo que titila va en su propia capa: así el pino, que es lo costoso de
          pintar, no se vuelve a dibujar en cada cuadro (hay pantallas encendidas
          todo el día). */}
      <svg className={styles.luces} viewBox="0 0 170 104" fill="none" focusable="false">
        {LUCES.map((luz, i) => (
          <g
            key={i}
            className={aviso ? styles.avisa : TITILEO[i % TITILEO.length]}
            style={aviso ? { animationDelay: i * PASO_AVISO_MS + "ms" } : undefined}
          >
            <circle cx={luz.x} cy={luz.y} r="8" fill={"url(#" + id + "-luz)"} />
            <circle cx={luz.x} cy={luz.y} r="1.8" fill="#fff6dc" />
          </g>
        ))}
        {/* Destello en la punta de la rama. */}
        <path className={styles.destello} d="M8 3Q8 8 13 8Q8 8 8 13Q8 8 3 8Q8 8 8 3Z" fill="#f3dca6" />
      </svg>
    </>
  );
}

// Hilo de luces por el borde de arriba; se desvanece hacia la izquierda. El
// dibujo mide más que cualquier contenedor: lo que sobra queda recortado.
const HILO_LARGO = 62 * 40;

function HiloDeLuces({ id, aviso }: { id: string; aviso: boolean }) {
  return (
    <div className={styles.hilo + (aviso ? " " + styles.hiloAvisa : "")}>
      <svg viewBox={"0 0 " + HILO_LARGO + " 16"} focusable="false">
        <defs>
          <pattern id={id + "-hilo"} width="62" height="16" patternUnits="userSpaceOnUse">
            <path d="M0 1Q31 13 62 1" stroke="#e9d3a0" strokeOpacity=".5" strokeWidth=".8" fill="none" />
            <circle cx="15.5" cy="6.7" r="5" fill={"url(#" + id + "-luz)"} />
            <circle cx="15.5" cy="6.7" r="1.6" fill="#fff6dc" />
            <circle cx="46.5" cy="6.7" r="5" fill={"url(#" + id + "-luz)"} />
            <circle cx="46.5" cy="6.7" r="1.6" fill="#fff6dc" />
          </pattern>
        </defs>
        <rect width={HILO_LARGO} height="16" fill={"url(#" + id + "-hilo)"} />
      </svg>
    </div>
  );
}

// Degradados compartidos por la guirnalda, las esferas y el botín del Grinch.
function Degradados({ id }: { id: string }) {
  return (
    <svg className={styles.degradados} width="0" height="0" focusable="false">
      <defs>
        <radialGradient id={id + "-oro"} cx="32%" cy="25%" r="75%">
          <stop stopColor="#fff2c3" /><stop offset=".4" stopColor="#e5bf76" /><stop offset="1" stopColor="#9f6a2f" />
        </radialGradient>
        <radialGradient id={id + "-azul"} cx="30%" cy="24%" r="80%">
          <stop stopColor="#c6ebf2" /><stop offset=".38" stopColor="#4aa5bd" /><stop offset=".76" stopColor="#1d6f8c" /><stop offset="1" stopColor="#0f4660" />
        </radialGradient>
        <radialGradient id={id + "-baya"} cx="32%" cy="28%" r="78%">
          <stop stopColor="#fff0c4" /><stop offset=".5" stopColor="#d9a955" /><stop offset="1" stopColor="#8f6126" />
        </radialGradient>
        <radialGradient id={id + "-luz"}>
          <stop stopColor="#ffe9b8" stopOpacity=".78" /><stop offset=".35" stopColor="#ffd88a" stopOpacity=".3" /><stop offset="1" stopColor="#ffd88a" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

// ── Esferas ──────────────────────────────────────────────────────────────────
// Cuelgan de la guirnalda. El hilo de la dorada se queda aunque se la lleven:
// así se nota que falta, y de ese mismo hilo cuelga Jack su calaverita.
function Esferas({ id, escena }: { id: string; escena: EscenaNavidena }) {
  const esferaOro = escena === "robo" ? styles.esferaRobandose
    : escena === "devolucion" ? styles.esferaVolviendo
    : escena === "regalo" ? styles.esferaReemplazandose
    : escena === "robada" || escena === "decorada" ? styles.esferaRobada : undefined;
  const hiloOro = escena === "robo" ? styles.tiron
    : escena === "devolucion" ? styles.recibirDeVuelta
    : escena === "regalo" ? styles.recibir : undefined;
  const hiloAzul = escena === "robo" || escena === "devolucion" ? styles.roce
    : escena === "regalo" ? styles.roceJack : undefined;
  return (
    <svg className={styles.esferas} viewBox="0 0 86 172" fill="none" focusable="false">
      <g className={styles.asentarOro}>
        <g className={hiloOro}>
          <path d="M30 0V29" stroke="#e2cc94" strokeWidth=".8" />
          <g className={esferaOro}>
            <rect x="26.5" y="29" width="7" height="5" rx="1.4" fill="#d5b575" />
            <circle cx="30" cy="44" r="10.5" fill={"url(#" + id + "-oro)"} />
            <path d="M24 38q-3 3-2 6" stroke="#fff6da" strokeWidth="1.6" strokeLinecap="round" opacity=".65" />
          </g>
          {(escena === "regalo" || escena === "decorada") && (
            <g className={escena === "regalo" ? styles.esferaColgandose : undefined} data-adorno="calaverita">
              <rect x="27" y="29" width="6" height="4" rx="1" fill="#d5b575" />
              <Calaverita />
            </g>
          )}
        </g>
      </g>
      <g className={styles.asentarAzul}>
        <g className={hiloAzul}>
          <path d="M64 0V58" stroke="#e2cc94" strokeWidth=".8" />
          <rect x="61" y="58" width="6" height="4.5" rx="1.2" fill="#cdb47a" />
          <circle cx="64" cy="72" r="9.5" fill={"url(#" + id + "-azul)"} />
          <path d="M59 66q-2.4 2.4-2 5.4" stroke="#e6f6f9" strokeWidth="1.4" strokeLinecap="round" opacity=".6" />
        </g>
      </g>
    </svg>
  );
}

// Con `devuelve` hace el mismo recorrido al revés: llega con la esfera en la
// mano, la cuelga en su hilo y se va sin nada.
function Grinch({ id, devuelve = false }: { id: string; devuelve?: boolean }) {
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
        {/* El brazo alcanza la misma esfera que cuelga de la guirnalda. */}
        <g className={styles.brazo}>
          <path d="M76 105Q48 106 37 73" stroke="#ad303c" strokeWidth="13" strokeLinecap="round" />
          <path d="M37 76l-6-10" stroke="#fff1d7" strokeWidth="11" strokeLinecap="round" />
          <path d="M32 69Q24 65 24 56L23 47Q24 43 27 48L29 54L29 44Q30 41 32 45L34 54L35 48Q38 45 38 50L38 58Q39 63 34 68Z" fill="#8fbd3c" stroke="#5e842c" strokeWidth=".8" />
          <g className={devuelve ? styles.botinDevuelto : styles.botin}>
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
              <rect x="27" y="29" width="6" height="4" rx="1" fill="#d5b575" />
              <Calaverita />
            </g>
          </g>
        </g>
      </g>
    </svg>
  );
}

/**
 * `aviso` enciende las luces en ola unos segundos (la pantalla de llamados lo
 * usa cuando entra un llamado nuevo).
 */
export function AdornosNavidenos({ escena, aviso = false }: { escena: EscenaNavidena; aviso?: boolean }) {
  const id = useId();
  return (
    <div className={styles.decoracion} aria-hidden="true">
      <Degradados id={id} />
      <HiloDeLuces id={id} aviso={aviso} />
      <Guirnalda id={id} aviso={aviso} />
      {/* Los visitantes entran por delante de la guirnalda y de las esferas. */}
      <div className={styles.escenario}>
        <Esferas id={id} escena={escena} />
        {escena === "robo" && <Grinch id={id} />}
        {escena === "devolucion" && <Grinch id={id} devuelve />}
        {escena === "regalo" && <Jack />}
      </div>
    </div>
  );
}
