/**
 * Genera el catálogo CIE-9-MC de procedimientos de la app (cie-9/codes.json) desde el PDF
 * oficial del MINSAL: "Clasificación Internacional de Procedimientos CIE-9-MC, versión 2024,
 * Lista Tabular, El Salvador" (salud.gob.sv, Unidad de Estadística e Información).
 *
 * El PDF es una tabla de 3 columnas (Grupo | Código | Nombre del procedimiento) sin bordes
 * dibujados, y la posición de las columnas cambia de una página a otra. Se lee con pdfjs:
 *  - La columna de nombres se detecta por página (la x donde empiezan casi todos los renglones).
 *  - Los códigos (NN, NN.N, NN.NN, y los del país con letra como 00.A1) están centrados
 *    verticalmente en su fila; el nombre llena la fila. Cada renglón de texto se asigna al
 *    código cuya fila lo contiene (programación dinámica sobre el centro de cada fila).
 *  - Título = primer renglón del nombre (más los que siguen si el primero llegó al margen
 *    derecho, o sea que se partió). El resto —sinónimos, Incluye, Excluye, Codificar además—
 *    se guarda en `notas`.
 *
 * Reglas (iguales a las del catálogo CIE-10): código y texto literales del documento; nunca
 * se borra un código de la app, aunque una versión futura del PDF ya no lo traiga.
 *
 * Uso:
 *   node scripts/actualizar-cie9.mjs <lista-tabular.pdf> --dry-run   # solo informa
 *   node scripts/actualizar-cie9.mjs <lista-tabular.pdf>             # escribe cie-9/codes.json
 */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DESTINO = resolve(ROOT, "cie-9/codes.json");

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const origen = args.find((a) => !a.startsWith("--"));
if (!origen) {
  console.error("Falta el PDF. Uso: node scripts/actualizar-cie9.mjs <lista-tabular.pdf> [--dry-run]");
  process.exit(1);
}

const pdfjs = await import(
  pathToFileURL(resolve(ROOT, "node_modules/pdfjs-dist/legacy/build/pdf.mjs")).href
);

/** La tabla empieza en la página 19 (antes hay introducción y créditos). */
const PAGINA_INICIO = 19;
/**
 * NN, NN.N, NN.NN y los del país con letra (00.A1, 00.G2…). En Oftalmología hay códigos
 * compuestos que se registran juntos ("13.2 + 13.71", "14.79 + 99.21 + 99.23"); una celda de
 * código puede partirse en dos renglones y terminar en "+".
 */
const RE_CODIGO = /^\d{2}(\.[0-9A-Z]{1,3})?( \+ \d{2}\.\d{1,2})*( \+)?$/;
const RE_NOTA = /^(Excluye|Incluye|Nota|Codificar|C[oó]digo)\b/i;
/** Renglón que termina en artículo, preposición o conjunción: la frase sigue en el de abajo. */
const RE_CONECTOR =
  /(^|\s)(de|del|la|el|los|las|con|sin|en|por|para|sobre|y|o|u|e|al|a|salvo|no|otro|otra|otros|otras|vía)$/i;

const normalizarEspacios = (s) =>
  s
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;:)\]])/g, "$1")
    .replace(/([(\[])\s+/g, "$1")
    .trim();

/** Mediana-modo de una lista de números redondeados. */
function modo(valores) {
  const m = new Map();
  for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
  let mejor = null;
  for (const [v, n] of m) if (!mejor || n > mejor[1]) mejor = [v, n];
  return mejor ? mejor[0] : null;
}

/** Une los fragmentos de un mismo renglón (misma y) en una línea de texto. */
function armarLineas(items) {
  const orden = [...items].sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas = [];
  for (const it of orden) {
    const l = lineas.find((l) => Math.abs(l.y - it.y) <= 2.5);
    if (l) l.items.push(it);
    else lineas.push({ y: it.y, items: [it] });
  }
  for (const l of lineas) {
    l.items.sort((a, b) => a.x - b.x);
    l.texto = normalizarEspacios(l.items.map((i) => i.s).join(" "));
    l.x = l.items[0].x;
    l.derecha = Math.max(...l.items.map((i) => i.x + i.w));
  }
  return lineas.sort((a, b) => b.y - a.y);
}

/**
 * Reparte los renglones (de arriba abajo) entre los códigos (de arriba abajo). Devuelve, por
 * código, los índices [desde, hasta) de sus renglones, y cuántos renglones iniciales quedaron
 * huérfanos (continúan la fila de la página anterior).
 */
function repartir(lineas, codigos) {
  const n = lineas.length;
  const m = codigos.length;
  const INF = 1e12;
  const costoGrupo = (a, b, cy) => {
    // renglones a..b-1
    const arriba = lineas[a].y;
    const abajo = lineas[b - 1].y;
    for (let k = a + 1; k < b; k++) if (lineas[k - 1].y - lineas[k].y > 22) return INF;
    const centro = (arriba + abajo) / 2;
    // La celda del código no siempre queda al centro: a veces queda media línea abajo o arriba.
    let c = Math.min(
      Math.abs(centro - cy),
      Math.abs(centro - (cy + 6.2)) + 1,
      Math.abs(centro - (cy - 6.2)) + 1
    );
    // Un solo renglón en una fila de dos renglones del grupo queda abajo, no al centro.
    if (b - a === 1) c = Math.min(c, Math.abs(arriba - (cy - 5.8)) + 0.5);
    // Lo que el texto dice de cómo empieza una fila: el título va primero; "Incluye:",
    // "Excluye:", "Nota:", "Codificar…" y los renglones que empiezan en minúscula o en
    // paréntesis son continuación de la fila anterior, no su comienzo.
    const primero = lineas[a].texto;
    if (RE_NOTA.test(primero)) c += 40;
    else if (
      /^([a-záéíóúñ]|[(\[][a-záéíóúñ])/.test(primero) ||
      (/^[(\[].*[)\]]$/.test(primero) && !/[)\]]\s*[A-Za-zÁ-ú/]/.test(primero)) || // todo el renglón es un paréntesis: "(NOC)", "(37.80 - 37.87)"
      /^[\d.\s-]+\)$/.test(primero) // cola de un rango: "35.28)"
    )
      c += 25;
    return c;
  };
  // dp[i][j] = costo mínimo de asignar los códigos 0..i-1 a los renglones 0..j-1 (tras huérfanos)
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(INF));
  const previo = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(-1));
  for (let j = 0; j <= n; j++) dp[0][j] = j * 3; // huérfanos iniciales
  for (let i = 1; i <= m; i++) {
    for (let j = i; j <= n; j++) {
      for (let a = i - 1; a < j; a++) {
        if (dp[i - 1][a] >= INF) continue;
        const c = dp[i - 1][a] + costoGrupo(a, j, codigos[i - 1].y);
        if (c < dp[i][j]) {
          dp[i][j] = c;
          previo[i][j] = a;
        }
      }
    }
  }
  if (dp[m][n] >= INF) return null;
  const rangos = new Array(m);
  let j = n;
  for (let i = m; i >= 1; i--) {
    const a = previo[i][j];
    rangos[i - 1] = [a, j];
    j = a;
  }
  return { rangos, huerfanos: j, costo: dp[m][n] };
}

/** Código normalizado: NN, NN.N, NN.NN, NN.NL…, y compuestos ("13.2 + 13.71", "95.04 + 95.02 o 95.03"). */
const RE_CODIGO_FINAL = /^\d{2}(\.[0-9A-Z]{1,3})?( [+o] \d{2}\.[0-9A-Z]{1,3})*$/;

/** Repara los descuidos de digitación del PDF: "7.31"→"07.31", "81. 9A"→"81.9A", "95 6A"→"95.6A". */
function normalizarCodigo(crudo) {
  let s = crudo
    // Categorías con el último dígito abierto: "77.0 [0 - 9]" es la categoría 77.0.
    .replace(/\s*\[\s*0\s*-?\s*9\s*\]\s*$/, "")
    .replace(/\.\s+/g, ".")
    .replace(/\s*\+\s*/g, " + ")
    .replace(/\s+o\s+/g, " o ")
    .replace(/ \+$/, "")
    .trim();
  s = s.replace(/^(\d{2}) (\d[0-9A-Z]{0,2})$/, "$1.$2");
  s = s.replace(/(^|[+o] )(\d)\.(?=\d)/g, "$10$2.");
  return s;
}

/**
 * Lee la columna de códigos de una página. Cada celda puede venir partida en trozos ("3" "5"
 * ".07" = 35.07), en dos renglones (códigos compuestos que terminan en "+" o siguen con "o …")
 * o con descuidos de digitación; todo eso se une y se normaliza. Cada código que se tuvo que
 * reparar queda con `original` para poder avisarlo.
 */
function leerCodigos(items, nameX, pagina, avisos) {
  const validos = items.filter((i) => RE_CODIGO.test(i.s) && i.x >= 140 && i.x + i.w <= nameX + 2);
  const izq = validos.length ? Math.min(...validos.map((i) => i.x)) - 8 : 140;
  const zona = items.filter(
    (i) =>
      i.x >= izq &&
      i.x + i.w <= nameX + 2 &&
      (/\d/.test(i.s) || i.s === "o" || i.s === "-") &&
      /^[\dA-Za-z. +\[\]-]{1,24}$/.test(i.s) &&
      !(/[a-z]{3,}/.test(i.s))
  );
  const lineas = [];
  for (const it of [...zona].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const l = lineas.find((l) => Math.abs(l.y - it.y) <= 2);
    if (l) l.items.push(it);
    else lineas.push({ y: it.y, items: [it] });
  }
  const celdas = [];
  for (const l of lineas.sort((a, b) => b.y - a.y)) {
    l.items.sort((a, b) => a.x - b.x);
    let t = l.items[0].s;
    for (let k = 1; k < l.items.length; k++) {
      const hueco = l.items[k].x - (l.items[k - 1].x + l.items[k - 1].w);
      t += (hueco < 3 ? "" : " ") + l.items[k].s;
    }
    const previa = celdas[celdas.length - 1];
    if (previa && previa.y - l.y <= 20 && (/(\+|\[0-?)$/.test(previa.crudo) || /^o\s/.test(t))) {
      previa.crudo += " " + t;
      previa.y = (previa.y + l.y) / 2;
      previa.items.push(...l.items);
    } else celdas.push({ crudo: t, y: l.y, items: [...l.items], x: l.items[0].x });
  }
  const codigos = [];
  const usados = new Set();
  for (const c of celdas) {
    const s = normalizarCodigo(c.crudo);
    c.items.forEach((i) => usados.add(i));
    if (!RE_CODIGO_FINAL.test(s)) {
      // Restos del "[0-9]" de las categorías abiertas que quedaron sueltos: no son códigos.
      if (/^[\[\]\d\s-]*$/.test(c.crudo) && /[\[\]-]/.test(c.crudo)) continue;
      avisos.push(`p.${pagina}: celda de código ilegible "${c.crudo}" (se ignora)`);
      continue;
    }
    codigos.push({ s, y: c.y, x: c.x, original: s === c.crudo ? undefined : c.crudo });
  }
  return { codigos, usados };
}

const doc = await pdfjs.getDocument({
  data: new Uint8Array(readFileSync(origen)),
  useSystemFonts: true,
}).promise;

const filas = []; // { code, titulo, notas[], grupo, pagina }
const avisos = [];
let ultimaConCodigos = PAGINA_INICIO - 1;

for (let n = PAGINA_INICIO; n <= doc.numPages; n++) {
  const page = await doc.getPage(n);
  const tc = await page.getTextContent();
  let items = tc.items
    .filter((i) => i.str.trim())
    .map((i) => ({ s: i.str.trim(), x: i.transform[4], y: i.transform[5], w: i.width }))
    .filter((i) => i.y > 70); // pie de página (número)

  // Encabezado de la tabla (solo en algunas páginas): se descarta.
  const enc = items.find((i) => /^Nombre del Procedimiento$/.test(i.s));
  if (enc) items = items.filter((i) => i.y < enc.y - 25);

  // Pie de capítulo ("Fuente: CIE-9-MC… Notas de Instrucción…"): todo lo que queda debajo no
  // es parte de la tabla.
  const pie = items.filter((i) => /^Fuente:/.test(i.s)).sort((a, b) => b.y - a.y)[0];
  if (pie) items = items.filter((i) => i.y > pie.y + 2);

  // Columna de nombres: x donde empiezan casi todos los renglones que no son códigos.
  const noCodigo = items.filter((i) => !RE_CODIGO.test(i.s) && i.x >= 200);
  const nameX = modo(noCodigo.map((i) => Math.round(i.x)));
  if (nameX === null) continue;

  const { codigos, usados } = leerCodigos(items, nameX, n, avisos);
  if (!codigos.length) {
    // Fin de la tabla: lo que sigue son anexos con otro formato.
    if (n > 200) break;
    continue;
  }
  ultimaConCodigos = n;

  const nombre = items.filter((i) => i.x >= nameX - 3 && !usados.has(i));
  const grupoItems = items.filter((i) => i.x < nameX - 3 && !usados.has(i));
  const lineas = armarLineas(nombre);
  const margen = Math.max(...lineas.map((l) => l.derecha));

  const rep = repartir(lineas, codigos);
  if (!rep) {
    avisos.push(`p.${n}: no se pudo repartir ${lineas.length} renglones entre ${codigos.length} códigos`);
    continue;
  }

  // Huérfanos: continúan la fila anterior (página previa).
  if (rep.huerfanos && filas.length) {
    for (let k = 0; k < rep.huerfanos; k++) filas[filas.length - 1].notas.push(lineas[k].texto);
  }

  codigos.forEach((c, idx) => {
    const [a, b] = rep.rangos[idx];
    const ls = lineas.slice(a, b);
    // Título: primer renglón y los que siguen mientras el anterior llegó al margen (se partió).
    let t = ls[0].texto;
    let usados = 1;
    // Se parte el título solo si el renglón siguiente es claramente la continuación: empieza en
    // minúscula, paréntesis o corchete, o el anterior termina en artículo, preposición o coma.
    // Un renglón largo seguido de otro que empieza en mayúscula es un sinónimo, no un título.
    const sigueTitulo = (prev, sig) =>
      /^[a-záéíóúñ(\[0-9]/.test(sig) ||
      /(,|\b(de|del|la|el|los|las|con|sin|en|por|para|sobre|a|y|o|u|e|al|un|una|otro|otra|otros|otras|no|salvo|desde|hacia|entre|vía))$/i.test(prev);
    while (
      usados < ls.length &&
      (ls[usados - 1].derecha >= margen - 12 ||
        /,$/.test(ls[usados - 1].texto) ||
        RE_CONECTOR.test(ls[usados - 1].texto)) &&
      !RE_NOTA.test(ls[usados].texto) &&
      ls[usados].x <= nameX + 3 &&
      sigueTitulo(t, ls[usados].texto)
    ) {
      t += " " + ls[usados].texto;
      usados++;
    }
    // Grupo (columna izquierda): renglones más cercanos a este código.
    const grupo = normalizarEspacios(
      armarLineas(grupoItems.filter((g) => Math.abs(g.y - c.y) <= 9))
        .map((l) => l.texto)
        .join(" ")
    );
    filas.push({
      code: c.s,
      titulo: normalizarEspacios(t),
      notas: ls.slice(usados).map((l) => l.texto),
      grupo,
      pagina: n,
      original: c.original,
    });
  });
}

// ─── Validación ─────────────────────────────────────────────────────────────

const porCodigo = new Map();
const duplicados = [];
for (const f of filas) {
  if (porCodigo.has(f.code)) duplicados.push(f.code);
  else porCodigo.set(f.code, f);
}
const sinTitulo = filas.filter((f) => !f.titulo);
const largos = filas.filter((f) => f.titulo.length > 160);
const sinPadre = filas.filter((f) => {
  if (/^\d{2}$/.test(f.code) || f.code.includes("+")) return false;
  // NN.NN (o NN.NL…) cuelga de NN.N; NN.N cuelga de NN.
  const padre = f.code.length >= 5 ? f.code.slice(0, 4) : f.code.slice(0, 2);
  return !porCodigo.has(padre);
});
const nivel = (c) =>
  c.includes("+") ? "compuesto" : /^\d{2}$/.test(c) ? "seccion" : /^\d{2}\.[0-9A-Z]$/.test(c) ? "categoria" : "subcategoria";
const porNivel = { seccion: 0, categoria: 0, subcategoria: 0, compuesto: 0 };
for (const f of filas) porNivel[nivel(f.code)]++;
const conLetra = filas.filter((f) => /[A-Z]/.test(f.code)).length;

console.log(`Páginas de tabla: ${PAGINA_INICIO}–${ultimaConCodigos} (PDF de ${doc.numPages})`);
console.log(`Filas leídas: ${filas.length} | únicas: ${porCodigo.size} | duplicados: ${duplicados.length}`);
console.log(`Por nivel:`, porNivel, `| con letra (del país): ${conLetra}`);
console.log(`Sin título: ${sinTitulo.length} | títulos de más de 160 letras: ${largos.length} | sin padre: ${sinPadre.length}`);
for (const a of avisos) console.log("AVISO", a);
const reparados = filas.filter((f) => f.original);
console.log(`Códigos reparados (mal escritos en el PDF): ${reparados.length}`);
for (const f of reparados) console.log(`  REPARADO p.${f.pagina}: "${f.original}" → ${f.code} | ${f.titulo.slice(0, 60)}`);
for (const d of [...new Set(duplicados)]) {
  const v = filas.filter((f) => f.code === d);
  console.log("DUPLICADO", d, v.map((f) => `p.${f.pagina}: ${f.titulo.slice(0, 70)}`).join("  ||  "));
}
if (sinPadre.length) console.log("Sin padre (ej.):", sinPadre.slice(0, 15).map((f) => f.code).join(", "));
if (largos.length) console.log("Títulos largos (ej.):", largos.slice(0, 5).map((f) => `${f.code} ${f.titulo.slice(0, 80)}…`));

if (dryRun) {
  console.log("--dry-run: no se escribió nada.");
  process.exit(0);
}

// Todas las filas del PDF entran, ordenadas por código (secciones y categorías antes de sus
// hijos). Algunos códigos están repetidos en el propio documento (dos procedimientos distintos
// con el mismo código): se conservan los dos, marcados `repetido`, y nunca se descarta uno en
// silencio. La columna "Grupo" del PDF sale: es un rótulo de página, no un capítulo confiable.
const veces = new Map();
for (const f of filas) veces.set(f.code, (veces.get(f.code) ?? 0) + 1);
const codigosFinal = [...filas]
  .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))
  .map((f) => {
    const e = { code: f.code, description: f.titulo };
    if (veces.get(f.code) > 1) e.repetido = true;
    // El PDF lo trae mal escrito ("7.31", "81. 9A"): el código va corregido y aquí cómo venía.
    if (f.original) e.codigoEnPdf = f.original;
    if (f.notas.length) e.notas = f.notas.join("\n");
    return e;
  });

if (!existsSync(dirname(DESTINO))) mkdirSync(dirname(DESTINO), { recursive: true });
writeFileSync(
  DESTINO,
  JSON.stringify(
    {
      fuente: "MINSAL - CIE-9-MC Lista Tabular de Procedimientos, versión 2024, El Salvador",
      extraido: new Date().toISOString().slice(0, 10),
      total: codigosFinal.length,
      codigos: codigosFinal,
    },
    null,
    0
  ).replace(/\{"code"/g, "\n{\"code\""),
  "utf8"
);
console.log(`Escrito ${DESTINO} (${codigosFinal.length} códigos).`);
