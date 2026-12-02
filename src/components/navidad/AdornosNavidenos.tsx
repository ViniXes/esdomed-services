import { useId } from "react";
import type { InvitadoNavideno } from "@/lib/navidad";
import styles from "./AdornosNavidenos.module.css";

// Los adornos de diciembre: una guirnalda de pino que abraza la esquina superior
// derecha, un hilo de luces que se desvanece hacia la izquierda y dos esferas que
// cuelgan de la guirnalda (más una roja, `esferaRoja`), y los visitantes: el
// Grinch y Jack cambian lo que cuelga; Santa, Rodolfo y el muñeco de nieve solo se
// asoman (`invitado`). Los llevan el banner de bienvenida, el login y la tarjeta
// del llamado en las pantallas de Consulta Externa. Con `rincon` (pantalla y
// login) van además unos regalos sobre una rama de pino en la esquina inferior
// izquierda, y Santa se asoma por detrás de ellos; sin regalos (banner), por el
// borde de abajo, a la derecha. Rodolfo entra por el borde derecho, debajo de las
// esferas, y el muñeco de nieve (solo el banner) se desliza por abajo a la derecha.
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

// ── Ramas de pino ────────────────────────────────────────────────────────────
// Una rama abraza una esquina: corre por el borde de arriba, dobla con la esquina
// y baja por el borde derecho. Todo cabe en el relleno que el contenedor ya tiene,
// así que no le quita espacio al contenido. Se teje siempre para la esquina
// superior derecha; la del rincón de los regalos se gira media vuelta al dibujarla.

// Azar con semilla: cada rama sale igual en cada carga y en cada equipo.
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

/**
 * `recta`, `radio` y `bajada` son los tres tramos de la rama; `talla` achica las
 * agujas. El borde derecho del contenedor queda en x = 16 + recta + radio + 2.
 */
function ramaDePino({ recta, radio, bajada, semilla, talla = 1 }: {
  recta: number; radio: number; bajada: number; semilla: number; talla?: number;
}) {
  const arco = radio * Math.PI / 2;
  const largo = recta + arco + bajada;
  const espina = (d: number) => {
    if (d <= recta) return { x: 16 + d, y: 2.5, tx: 1, ty: 0, nx: 0, ny: 1 };
    if (d <= recta + arco) {
      const a = (d - recta) / radio;
      return {
        x: 16 + recta + radio * Math.sin(a), y: 2.5 + radio - radio * Math.cos(a),
        tx: Math.cos(a), ty: Math.sin(a), nx: -Math.sin(a), ny: Math.cos(a),
      };
    }
    return { x: 16 + recta + radio, y: 2.5 + radio + d - recta - arco, tx: 0, ty: 1, nx: -1, ny: 0 };
  };

  // Cuatro capas de agujas, de la sombra a la escarcha. Las ramas crecen desde la
  // esquina hacia las dos puntas, así que las agujas se inclinan alejándose de ella;
  // la rama es más llena en la esquina y se afina hacia las puntas.
  const azar = sembrar(semilla);
  const capas = [
    { color: "#134a48", ancho: 1.9, largo: 16.5, cada: 1.3, d: "" },
    { color: "#2a7a62", ancho: 1.5, largo: 14, cada: 2, d: "" },
    { color: "#4fa07e", ancho: 1.2, largo: 10.5, cada: 0.8, d: "" },
    { color: "#bfe3cf", ancho: 0.9, largo: 6, cada: 0.22, d: "" },
  ];
  const medio = recta + arco / 2;
  const aguja = (capa: { d: string }, d: number, grados: number, mide: number, fondo: number) => {
    const p = espina(d);
    const sentido = Math.max(-1, Math.min(1, (d - medio) / 18));
    const inclinacion = grados * Math.PI / 180;
    const dx = p.nx * Math.cos(inclinacion) + p.tx * sentido * Math.sin(inclinacion);
    const dy = p.ny * Math.cos(inclinacion) + p.ty * sentido * Math.sin(inclinacion);
    const escala = mide / (Math.hypot(dx, dy) || 1);
    capa.d += "M" + r1(p.x + p.nx * fondo) + " " + r1(p.y + p.ny * fondo) + "l" + r1(dx * escala) + " " + r1(dy * escala);
  };
  const lleno = (d: number) =>
    (0.3 + 0.7 * suave(d / 28)) * (0.3 + 0.7 * suave((largo - d) / 24))
    * (1 + 0.28 * Math.exp(-(((d - medio) / 58) ** 2)));
  for (let d = 1; d < largo; d += 2.2) {
    for (const capa of capas) {
      const cuantas = Math.floor(capa.cada) + (azar() < capa.cada % 1 ? 1 : 0);
      for (let i = 0; i < cuantas; i++) {
        aguja(capa, d + (azar() - 0.5) * 2.2, 12 + 52 * azar(), capa.largo * talla * lleno(d) * (0.65 + 0.6 * azar()), -1.5 + 3.5 * azar());
      }
    }
  }
  // Ramitas que sobresalen: rompen el borde parejo para que no parezca un fleco.
  for (let d = 20; d < largo - 14; d += 21 + 10 * azar()) {
    for (let i = 0; i < 5; i++) {
      aguja(capas[i % 2 ? 1 : 2], d + (i - 2) * 1.1, 4 + i * 13 + 6 * azar(), (15 + 5 * azar()) * talla * lleno(d), 1.5);
    }
  }

  /** Un punto de la rama, a `d` de su punta y `hondo` hacia dentro. */
  const dentro = (d: number, hondo: number) => {
    const p = espina(d);
    return { x: r1(p.x + p.nx * hondo), y: r1(p.y + p.ny * hondo) };
  };
  return { capas, dentro };
}

// Guirnalda de la esquina superior derecha. Unidades del viewBox (170 × 104);
// x = 170 es el borde derecho del contenedor.
const GUIRNALDA = ramaDePino({ recta: 124, radio: 28, bajada: 66, semilla: 2026 });
// De la punta de la rama a la esquina y hacia abajo: en ese orden corre la ola del aviso.
const LUCES = [22, 47, 73, 98, 121, 152, 181, 205, 226].map((d, i) => GUIRNALDA.dentro(d, 7 + (i % 2) * 3));
const BAYAS = [36, 112, 196].map((d) => GUIRNALDA.dentro(d, 9.5));
// Solo algunas luces titilan, cada grupo a su ritmo.
const TITILEO = [styles.titilaUno, undefined, styles.titilaDos, undefined, styles.titilaTres, undefined];
const PASO_AVISO_MS = 70;

// Rama del rincón de los regalos (viewBox 150 × 120; x = 0 es el borde izquierdo
// del contenedor e y = 120, el de abajo). Es más corta y de aguja más fina.
const RAMA_RINCON = ramaDePino({ recta: 104, radio: 22, bajada: 44, semilla: 1224, talla: 0.86 });
const RINCON_ANCHO = 16 + 104 + 22 + 2;
const RINCON_ALTO = 120;
const GIRO_RINCON = "matrix(-1 0 0 -1 " + RINCON_ANCHO + " " + RINCON_ALTO + ")";
const enRincon = (d: number, hondo: number) => {
  const p = RAMA_RINCON.dentro(d, hondo);
  return { x: r1(RINCON_ANCHO - p.x), y: r1(RINCON_ALTO - p.y) };
};
// Solo donde la rama no queda tapada por las cajas: la punta, la esquina y el tramo que sube.
const LUCES_RINCON = [[9, 8], [119, 7], [143, 9], [162, 7]].map(([d, hondo]) => enRincon(d, hondo));
const BAYAS_RINCON = [[21, 8], [153, 9.5]].map(([d, hondo]) => enRincon(d, hondo));

function Luz({ x, y, id, clase, espera }: { x: number; y: number; id: string; clase?: string; espera?: number }) {
  return (
    <g className={clase} style={espera === undefined ? undefined : { animationDelay: espera + "ms" }}>
      <circle cx={x} cy={y} r="8" fill={"url(#" + id + "-luz)"} />
      <circle cx={x} cy={y} r="1.8" fill="#fff6dc" />
    </g>
  );
}

function Bayas({ x, y, id }: { x: number; y: number; id: string }) {
  return (
    <g fill={"url(#" + id + "-baya)"}>
      <circle cx={x} cy={y} r="2.3" />
      <circle cx={x + 3.5} cy={y + 1.5} r="1.9" />
      <circle cx={x + 1.2} cy={y + 3.6} r="1.7" />
    </g>
  );
}

function Guirnalda({ id, aviso }: { id: string; aviso: boolean }) {
  return (
    <>
      <svg className={styles.guirnalda} viewBox="0 0 170 104" fill="none" focusable="false">
        {GUIRNALDA.capas.map((capa) => (
          <path key={capa.color} d={capa.d} stroke={capa.color} strokeWidth={capa.ancho} strokeLinecap="round" />
        ))}
        {BAYAS.map((b, i) => <Bayas key={i} x={b.x} y={b.y} id={id} />)}
      </svg>
      {/* Lo que titila va en su propia capa: así el pino, que es lo costoso de
          pintar, no se vuelve a dibujar en cada cuadro (hay pantallas encendidas
          todo el día). */}
      <svg className={styles.luces} viewBox="0 0 170 104" fill="none" focusable="false">
        {LUCES.map((luz, i) => (
          <Luz
            key={i}
            x={luz.x}
            y={luz.y}
            id={id}
            clase={aviso ? styles.avisa : TITILEO[i % TITILEO.length]}
            espera={aviso ? i * PASO_AVISO_MS : undefined}
          />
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

// Degradados compartidos por la guirnalda, las esferas, el botín del Grinch y la
// nariz de Rodolfo.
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
        <radialGradient id={id + "-rojo"} cx="31%" cy="25%" r="78%">
          <stop stopColor="#ffd2c8" /><stop offset=".38" stopColor="#dc4650" /><stop offset=".78" stopColor="#a92431" /><stop offset="1" stopColor="#74161f" />
        </radialGradient>
        <radialGradient id={id + "-nariz"} cx="34%" cy="28%" r="78%">
          <stop stopColor="#ffc2b0" /><stop offset=".42" stopColor="#e5404a" /><stop offset="1" stopColor="#a12431" />
        </radialGradient>
        <radialGradient id={id + "-brillo"}>
          <stop stopColor="#ff8a78" stopOpacity=".85" /><stop offset=".4" stopColor="#f2545a" stopOpacity=".34" /><stop offset="1" stopColor="#f2545a" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  );
}

// ── Esferas ──────────────────────────────────────────────────────────────────
// Cuelgan de la guirnalda. El hilo de la dorada se queda aunque se la lleven:
// así se nota que falta, y de ese mismo hilo cuelga Jack su calaverita.
// La roja (`roja`) es de la pantalla de llamados: cuelga a la izquierda de las
// otras dos, fuera del escenario de los visitantes, y nadie la toca.
function Esferas({ id, escena, invitado, roja }: { id: string; escena: EscenaNavidena; invitado: InvitadoNavideno | null; roja: boolean }) {
  const esferaOro = escena === "robo" ? styles.esferaRobandose
    : escena === "devolucion" ? styles.esferaVolviendo
    : escena === "regalo" ? styles.esferaReemplazandose
    : escena === "robada" || escena === "decorada" ? styles.esferaRobada : undefined;
  const hiloOro = escena === "robo" ? styles.tiron
    : escena === "devolucion" ? styles.recibirDeVuelta
    : escena === "regalo" ? styles.recibir : undefined;
  // A la azul la rozan los que pasan por su lado: el Grinch, Jack y las astas de Rodolfo.
  const hiloAzul = escena === "robo" || escena === "devolucion" ? styles.roce
    : escena === "regalo" ? styles.roceJack
    : invitado === "reno" ? styles.roceReno : undefined;
  return (
    <svg className={styles.esferas + (roja ? " " + styles.conRoja : "")} viewBox="0 0 86 172" fill="none" focusable="false">
      {roja && (
        <g className={styles.asentarRoja}>
          <path d="M-8 0V44" stroke="#e2cc94" strokeWidth=".8" />
          <rect x="-11.3" y="44" width="6.6" height="4.8" rx="1.3" fill="#d5b575" />
          <circle cx="-8" cy="58.5" r="10" fill={"url(#" + id + "-rojo)"} />
          <path d="M-13.7 52.8q-2.8 2.8-1.9 5.6" stroke="#ffe3da" strokeWidth="1.5" strokeLinecap="round" opacity=".65" />
        </g>
      )}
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

// ── Rodolfo ──────────────────────────────────────────────────────────────────
// Mete la cabeza por el borde derecho, debajo de las esferas: al llegar roza la
// azul con las astas, se le enciende la nariz y se va. El dibujo va en unidades
// propias (el centro de la cabeza es 0,0) y se coloca con el translate.
function Rodolfo({ id }: { id: string }) {
  return (
    <svg className={styles.reno} viewBox="0 0 86 172" fill="none" focusable="false">
      <g className={styles.visitaReno}>
        <g transform="translate(60 122)">
          <g className={styles.saludoReno}>
            {/* Asta del otro lado. */}
            <path d="M14 -13Q14 -27 22 -36M14.6 -22L8.5 -28.5M17 -30L12.8 -38" stroke="#a9834f" strokeWidth="2.6" strokeLinecap="round" />
            {/* Cuello: sale por el borde de la tarjeta. */}
            <path d="M1 10Q7 27 22 37Q32 43 46 47V-3Q28 -9 14 -7Z" fill="#8d5a34" />
            <path d="M2.4 14Q8.5 28.5 23 37.6Q32 43 46 47V39Q30 36 19 27.5Q11 21 8 12.5Z" fill="#c79b6b" />
            {/* Collar con cascabel. */}
            <path d="M5 21Q20 20 39 4" stroke="#bd3842" strokeWidth="6.5" />
            <path d="M6 18.4Q20 17.4 37.5 2.6" stroke="#db6470" strokeWidth="1" strokeLinecap="round" />
            <g className={styles.cascabelReno}>
              <circle cx="10" cy="28" r="4.2" fill={"url(#" + id + "-oro)"} />
              <path d="M7.6 29.2h4.8M10 29.2v2.2" stroke="#7c5320" strokeWidth=".9" strokeLinecap="round" />
            </g>
            <g className={styles.orejaReno}>
              <path d="M13 -10Q21 -23 30 -18Q28 -8 16 -5Z" fill="#a9713f" stroke="#7c4f2a" strokeWidth=".8" />
              <path d="M17 -10Q22 -17.5 27 -16Q25 -10.5 18.5 -8Z" fill="#e3a48f" />
            </g>
            {/* Cabeza de perfil: mira hacia el llamado. */}
            <path d="M8 -15Q-2 -15 -9 -8Q-17 -3 -22 -3Q-27 -2 -26 4Q-25 10 -17 11Q-8 12 -2 14Q8 17 15 10Q22 2 19 -8Q16 -15 8 -15Z" fill="#a9713f" stroke="#7c4f2a" strokeWidth=".8" />
            <path d="M-24.5 -1Q-18 -4.5 -10.5 -1.5Q-6.5 5 -10.5 10.2Q-18 12 -24 8.5Q-27 4 -24.5 -1Z" fill="#dcbb8d" />
            <path d="M-21.5 8Q-16.5 10.6 -11.5 7.6" stroke="#7c4f2a" strokeWidth="1.1" strokeLinecap="round" />
            <circle cx="5" cy="5" r="3.4" fill="#e08f7c" opacity=".5" />
            <g className={styles.ojoReno}>
              <ellipse cx="-3.2" cy="-5.4" rx="3.1" ry="3.7" fill="#fff6e6" />
              <circle cx="-4.1" cy="-5" r="2" fill="#2a1d16" />
              <circle cx="-4.8" cy="-5.9" r=".65" fill="#fff" />
            </g>
            <path d="M-7.2 -10.2Q-3 -12.4 1.2 -9.8" stroke="#6b4324" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M3.5 -14.6Q1.5 -20 6.6 -18.6Q6 -22 10.8 -19.8Q12.4 -16 10 -14Z" fill="#8d5a34" />
            {/* Asta de este lado. */}
            <path d="M8.5 -14.5Q6.5 -29 14 -41M7.8 -24L1 -30.5M9.6 -33L4.4 -41" stroke="#dcbd80" strokeWidth="3" strokeLinecap="round" />
            {/* La nariz roja, con su resplandor. */}
            <circle className={styles.narizBrilla} cx="-24.5" cy=".5" r="16" fill={"url(#" + id + "-brillo)"} />
            <circle cx="-24.5" cy=".5" r="5" fill={"url(#" + id + "-nariz)"} />
            <path d="M-27.4 -1.6q1-1.6 2.8-1.6" stroke="#ffe3da" strokeWidth="1.1" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </svg>
  );
}

// ── Muñeco de nieve (solo el banner) ─────────────────────────────────────────
// Entra deslizándose por el borde derecho, abajo, frena levantando nieve,
// parpadea, saluda con la rama, se levanta el sombrero y se va por donde vino.
// Mira hacia el saludo: la nariz y el brazo que saluda van a la izquierda.
const COPOS = [
  { x: 37, y: 115, r: 1.7 },
  { x: 43, y: 110, r: 1.2 },
  { x: 32, y: 109, r: 1 },
];
const SONRISA = [[55.4, 48.6], [58.4, 50.6], [62, 51.3], [65.6, 50.6], [68.6, 48.6]];

function MunecoDeNieve({ id }: { id: string }) {
  const nieve = "url(#" + id + "-nieve)";
  return (
    <svg className={styles.muneco} viewBox="0 0 110 120" fill="none" focusable="false">
      <defs>
        <radialGradient id={id + "-nieve"} cx="36%" cy="30%" r="78%">
          <stop stopColor="#ffffff" />
          <stop offset=".6" stopColor="#e8f2f7" />
          <stop offset="1" stopColor="#b4cfdf" />
        </radialGradient>
      </defs>
      <g className={styles.visitaMuneco}>
        {/* Brazo de atrás, hacia el borde. */}
        <path d="M76 69L93 60M88 62.6L90.5 56.4" stroke="#6b4a2e" strokeWidth="2.2" strokeLinecap="round" />
        {/* Tres bolas de nieve: la de abajo se hunde en el borde. */}
        <circle cx="62" cy="104" r="22" fill={nieve} />
        <circle cx="62" cy="71" r="16" fill={nieve} />
        <circle cx="62" cy="65" r="1.6" fill="#26303a" />
        <circle cx="62" cy="72" r="1.6" fill="#26303a" />
        <circle cx="62" cy="79" r="1.6" fill="#26303a" />
        {/* Brazo que saluda: gira desde el hombro. */}
        <g className={styles.brazoMuneco}>
          <path d="M48 66L31 53M36 56.8L32.5 49.6M36 56.8L28.6 57.6" stroke="#6b4a2e" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <circle cx="62" cy="43" r="12.5" fill={nieve} />
        {/* Bufanda: la punta ondea con el viaje. */}
        <g className={styles.puntaBufanda}>
          <path d="M66 54L70.5 72L64.5 73L61.5 55Z" fill="#a92f38" />
          <path d="M65.2 69.8L70 69M66 72.6L70.4 71.8" stroke="#fff1d7" strokeWidth="1.1" strokeLinecap="round" />
        </g>
        <path d="M50 51.5Q62 58.5 74 51.5L75 56.6Q62 63.6 49 56.6Z" fill="#c33f49" />
        <path d="M51 53.4Q62 59.6 73 53.4" stroke="#db6470" strokeWidth="1" strokeLinecap="round" />
        {/* Ojos, nariz de zanahoria y sonrisa de carbón. */}
        <g className={styles.ojosMuneco}>
          <circle cx="57.5" cy="39.5" r="1.7" fill="#26303a" />
          <circle cx="66" cy="39.5" r="1.7" fill="#26303a" />
        </g>
        <path d="M61.5 42.6L47 46.4L61.6 46.6Z" fill="#e98a3a" />
        <path d="M55.5 44.2l.6 2.2M51.6 45.2l.4 1.3" stroke="#c4661f" strokeWidth=".7" strokeLinecap="round" />
        {SONRISA.map(([x, y], i) => <circle key={i} cx={x} cy={y} r=".95" fill="#26303a" />)}
        {/* Sombrero de copa con una ramita de acebo: se lo levanta para saludar. */}
        <g transform="rotate(-8 62 33)">
          <g className={styles.sombreroMuneco}>
            <rect x="47.5" y="31" width="29" height="3.6" rx="1.8" fill="#1f2a33" />
            <rect x="52" y="15" width="20" height="17" rx="1.4" fill="#26323d" />
            <rect x="52" y="26.4" width="20" height="3.6" fill="#bd3842" />
            <path d="M54.6 17v8" stroke="#3d4d5b" strokeWidth="1.4" strokeLinecap="round" />
            <path d="M66 28.2q3.6-3.4 7-.6q-3.4 3-7 .6Z" fill="#2f7d4f" />
            <path d="M66 28.2q-1-4.4 2.4-6.4q1 4.2-2.4 6.4Z" fill="#3c9460" />
            <circle cx="65.6" cy="28.6" r="1.5" fill="#d94550" />
            <circle cx="63.6" cy="27.6" r="1.3" fill="#c33f49" />
          </g>
        </g>
        {/* Nieve que levanta al frenar. */}
        {COPOS.map((c, i) => (
          <circle key={i} className={styles.copoMuneco} style={{ animationDelay: i * 90 + "ms" }} cx={c.x} cy={c.y} r={c.r} fill="#f4fbff" />
        ))}
      </g>
    </svg>
  );
}

// ── Rincón de los regalos ────────────────────────────────────────────────────
// Esquina inferior izquierda de la pantalla de llamados: arriba cuelga la
// guirnalda y abajo se apoyan los regalos, sobre una rama más corta. Santa se
// asoma por detrás de la caja azul, así que va entre la rama y las cajas.
function Santa() {
  return (
    <svg className={styles.santa} viewBox="0 0 150 120" fill="none" focusable="false">
      <g className={styles.visitaSanta}>
        <g transform="translate(54 46)">
          {/* Abrigo: asoma a los lados de la caja. */}
          <path d="M-30 74Q-33 39 -23 30Q0 17 23 30Q33 39 30 74Z" fill="#a92f38" />
          {/* Brazo que saluda. */}
          <g className={styles.brazoSanta}>
            <path d="M20 34Q31 22 35 4" stroke="#ad303c" strokeWidth="10" strokeLinecap="round" />
            <path d="M34.6 6L36 -1" stroke="#f1dfb8" strokeWidth="11" strokeLinecap="round" />
            <path d="M32.5 -3.5Q31 -14.5 36.5 -18Q42.5 -19.5 44 -10.5Q47 -14 49 -11Q49.5 -6.5 44 -2.5Z" fill="#fffaf0" stroke="#dccba6" strokeWidth=".7" />
          </g>
          {/* Barba. */}
          <path d="M-17 -1Q-22 15 -12 26Q-6 34 0 34Q6 34 12 26Q22 15 17 -1Z" fill="#fff1d7" />
          <path d="M-11 18q3 5 6 0M-3 23q3 5 6 0M5 18q3 5 6 0" stroke="#dcc9a0" strokeWidth="1.1" strokeLinecap="round" />
          {/* Cara, mejillas y ojos. */}
          <path d="M-15 -9Q-16.5 6 -8 10H8Q16.5 6 15 -9Q0 -15 -15 -9Z" fill="#f2c9a5" />
          <circle cx="-9.4" cy="3.4" r="3.7" fill="#e68f85" opacity=".6" />
          <circle cx="9.4" cy="3.4" r="3.7" fill="#e68f85" opacity=".6" />
          <g className={styles.ojosSanta}>
            <ellipse cx="-6.5" cy="-2.6" rx="1.7" ry="2.3" fill="#2b2a33" />
            <ellipse cx="6.5" cy="-2.6" rx="1.7" ry="2.3" fill="#2b2a33" />
          </g>
          <path d="M-10.5 -7.2Q-6.5 -10 -3 -7.2M3 -7.2Q6.5 -10 10.5 -7.2" stroke="#fff6e4" strokeWidth="2.4" strokeLinecap="round" />
          {/* Boca, bigote y nariz. */}
          <path d="M-3.4 9.6Q0 13.6 3.4 9.6Z" fill="#9a3b3b" />
          <path d="M0 5.6Q-6 1.6 -14 6.2Q-9 12.6 0 8.6Q9 12.6 14 6.2Q6 1.6 0 5.6Z" fill="#fffaf0" stroke="#e2d3b1" strokeWidth=".6" />
          <circle cx="0" cy="2.4" r="3.3" fill="#eaa58f" />
          <path d="M-1.7 1q1-1.5 2.7-1.1" stroke="#fbd9c6" strokeWidth="1" strokeLinecap="round" />
          {/* Gorro doblado con pompón. */}
          <path d="M-15.5 -12Q-13 -35 3 -38Q21 -41 25 -16L17 -23Q9 -26 13 -12Z" fill="#bd3842" />
          <path d="M-15.5 -11.5Q0 -18.5 15.5 -11.5" stroke="#fff1d7" strokeWidth="8.5" strokeLinecap="round" />
          <circle cx="25" cy="-13" r="5.5" fill="#fff1d7" />
          <path d="M-7 -24Q-2 -32.5 7 -33" stroke="#db6470" strokeWidth="2" strokeLinecap="round" />
        </g>
      </g>
    </svg>
  );
}

// Las tres cajas se apoyan en el borde de abajo. Los lazos llevan dos asas, el
// hueco de cada una y el nudo.
function Lazo({ x, y, t, color, sombra, nudo }: { x: number; y: number; t: number; color: string; sombra: string; nudo: string }) {
  return (
    <g transform={"translate(" + x + " " + y + ") scale(" + t + ")"}>
      <path d="M-1.5 1Q-5 5 -7 9L-3.5 9.5Q-2 5 0 2ZM1.5 1Q5 5 7 9L3.5 9.5Q2 5 0 2Z" fill={sombra} />
      <path d="M0 0C-6 -10 -15 -12 -14.5 -5.5C-14 0 -6 1 0 0ZM0 0C6 -10 15 -12 14.5 -5.5C14 0 6 1 0 0Z" fill={color} />
      <path d="M-2.5 -2C-6 -7 -10.5 -8 -10.2 -5.2C-10 -2.4 -6 -1.4 -2.5 -2ZM2.5 -2C6 -7 10.5 -8 10.2 -5.2C10 -2.4 6 -1.4 2.5 -2Z" fill={sombra} />
      <ellipse cx="0" cy="-1" rx="3.2" ry="2.8" fill={nudo} />
    </g>
  );
}

function Regalos() {
  return (
    <svg className={styles.regalos} viewBox="0 0 150 120" fill="none" focusable="false">
      {/* Caja azul, al fondo: por detrás de ella se asoma Santa. */}
      <rect x="36" y="84" width="36" height="36" fill="#2b8ca8" />
      <path d="M42 95h.01M47 108h.01M44 115h.01M63 99h.01M66 111h.01M61 91h.01" stroke="#c6ebf2" strokeWidth="2" strokeLinecap="round" opacity=".5" />
      <rect x="62" y="84" width="10" height="36" fill="#0f4660" opacity=".3" />
      <rect x="51" y="84" width="6" height="36" fill="#e5bf76" />
      <rect x="36" y="84" width="36" height="3" fill="#041420" opacity=".24" />
      <rect x="34" y="76" width="40" height="9" rx="1.5" fill="#4aa5bd" />
      <rect x="51" y="76" width="6" height="9" fill="#f0d08a" />
      <path d="M36 77.7h36" stroke="#c6ebf2" strokeWidth=".8" strokeLinecap="round" opacity=".7" />
      <Lazo x={54} y={76.6} t={1} color="#e5bf76" sombra="#b08338" nudo="#f3d894" />
      {/* Caja roja, la pequeña. */}
      <rect x="21" y="103" width="20" height="17" fill="#a92f38" />
      <rect x="35" y="103" width="6" height="17" fill="#041420" opacity=".2" />
      <rect x="29.5" y="103" width="3.4" height="17" fill="#fff1d7" />
      <rect x="21" y="103" width="20" height="2" fill="#041420" opacity=".24" />
      <rect x="19.8" y="98.6" width="22.4" height="5.2" rx="1" fill="#c33f49" />
      <rect x="29.5" y="98.6" width="3.4" height="5.2" fill="#fffaf0" />
      <Lazo x={31.2} y={99} t={0.56} color="#fff1d7" sombra="#d7c08f" nudo="#fffaf0" />
      {/* Caja crema, delante de la azul. */}
      <rect x="67" y="100" width="24" height="20" fill="#f1dfb8" />
      <rect x="84" y="100" width="7" height="20" fill="#8f6126" opacity=".2" />
      <rect x="77" y="100" width="4.2" height="20" fill="#bd3842" />
      <rect x="67" y="100" width="24" height="2.4" fill="#5a3b12" opacity=".22" />
      <rect x="65.6" y="94.6" width="26.8" height="6" rx="1.2" fill="#fff1d7" />
      <rect x="77" y="94.6" width="4.2" height="6" fill="#d14b55" />
      <Lazo x={79.1} y={95.1} t={0.7} color="#c33f49" sombra="#8e2630" nudo="#db6470" />
    </svg>
  );
}

// Chispas sobre los regalos cuando Santa saluda.
const CHISPAS = [
  { x: 23, y: 85, t: 1.2 },
  { x: 101, y: 80, t: 1.5 },
  { x: 122, y: 100, t: 1 },
];

function Rincon({ id, aviso, invitado }: { id: string; aviso: boolean; invitado: InvitadoNavideno | null }) {
  return (
    <div className={styles.rincon}>
      <svg className={styles.rinconPino} viewBox="0 0 150 120" fill="none" focusable="false">
        <g transform={GIRO_RINCON}>
          {RAMA_RINCON.capas.map((capa) => (
            <path key={capa.color} d={capa.d} stroke={capa.color} strokeWidth={capa.ancho} strokeLinecap="round" />
          ))}
        </g>
        {BAYAS_RINCON.map((b, i) => <Bayas key={i} x={b.x} y={b.y} id={id} />)}
      </svg>
      {invitado === "santa" && <Santa />}
      <Regalos />
      <svg className={styles.rinconLuces} viewBox="0 0 150 120" fill="none" focusable="false">
        {LUCES_RINCON.map((luz, i) => (
          <Luz
            key={i}
            x={luz.x}
            y={luz.y}
            id={id}
            clase={aviso ? styles.avisa : TITILEO[(i + 2) % TITILEO.length]}
            espera={aviso ? (LUCES.length + i) * PASO_AVISO_MS : undefined}
          />
        ))}
        {invitado === "santa" && CHISPAS.map((c, i) => (
          <g key={i} transform={"translate(" + c.x + " " + c.y + ") scale(" + c.t + ")"}>
            <path
              className={styles.chispa}
              style={{ animationDelay: i * 130 + "ms" }}
              d="M0 -5Q0 0 5 0Q0 0 0 5Q0 0 -5 0Q0 0 0 -5Z"
              fill="#f3dca6"
            />
          </g>
        ))}
      </svg>
    </div>
  );
}

/**
 * `aviso` enciende las luces en ola unos segundos (la pantalla de llamados lo
 * usa cuando entra un llamado nuevo). `rincon` suma los regalos de la esquina
 * inferior izquierda; `esferaRoja`, una tercera esfera junto a las otras dos; e
 * `invitado`, a quien se asoma en ese momento.
 */
export function AdornosNavidenos({ escena, aviso = false, rincon = false, esferaRoja = false, invitado = null }: {
  escena: EscenaNavidena;
  aviso?: boolean;
  rincon?: boolean;
  esferaRoja?: boolean;
  invitado?: InvitadoNavideno | null;
}) {
  const id = useId();
  return (
    <div className={styles.decoracion} aria-hidden="true">
      <Degradados id={id} />
      <HiloDeLuces id={id} aviso={aviso} />
      <Guirnalda id={id} aviso={aviso} />
      {/* Los visitantes entran por delante de la guirnalda y de las esferas. */}
      <div className={styles.escenario}>
        <Esferas id={id} escena={escena} invitado={invitado} roja={esferaRoja} />
        {escena === "robo" && <Grinch id={id} />}
        {escena === "devolucion" && <Grinch id={id} devuelve />}
        {escena === "regalo" && <Jack />}
        {invitado === "reno" && <Rodolfo id={id} />}
      </div>
      {/* Sin regalos, Santa se asoma por el borde de abajo, a la derecha. */}
      {invitado === "santa" && !rincon && (
        <div className={styles.santaSuelto}>
          <Santa />
        </div>
      )}
      {invitado === "muneco" && <MunecoDeNieve id={id} />}
      {rincon && <Rincon id={id} aviso={aviso} invitado={invitado} />}
    </div>
  );
}
