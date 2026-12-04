import { MESES, valorComoTexto } from "@/lib/matrizCuidadosCriticos";

// El campo MES de la ficha guarda solo el nombre del mes: el año se deduce aquí.

/** Año de la última vez que empezó ese mes (0 = enero): en enero, "diciembre" es del año pasado. */
export function anioMasRecienteDelMes(mesIndice: number, hoy = new Date()) {
  return mesIndice > hoy.getMonth() ? hoy.getFullYear() - 1 : hoy.getFullYear();
}

/**
 * Año al que pertenece el MES de una ficha: el más cercano a su fecha de ingreso
 * (si falta, a la de creación), porque MES = DICIEMBRE con fecha de enero es del
 * año anterior.
 */
export function anioFichaCuidadosCriticos(ficha: { datos?: Record<string, unknown>; creadoEn?: unknown }): number | null {
  const fecha = fechaCuidadosCriticos(ficha.datos?.fecha_ingreso_al_servicio) ?? fechaCuidadosCriticos(ficha.creadoEn);
  if (!fecha) return null;
  const mes = MESES.indexOf(valorComoTexto(ficha.datos?.mes).trim().toUpperCase());
  if (mes < 0) return fecha.getFullYear();
  const distancia = mes - fecha.getMonth();
  if (distancia > 6) return fecha.getFullYear() - 1;
  if (distancia < -6) return fecha.getFullYear() + 1;
  return fecha.getFullYear();
}

export type FiltroAnio = number | "todos";

/** Sin fecha de ingreso ni de creación no se puede saber el año: no se esconde. */
export function fichaEnAnio(ficha: Parameters<typeof anioFichaCuidadosCriticos>[0], anio: FiltroAnio) {
  if (anio === "todos") return true;
  const propio = anioFichaCuidadosCriticos(ficha);
  return propio === null || propio === anio;
}

/** Opciones del filtro de año: los de las fichas, el actual y el seleccionado. */
export function aniosDeFichas(fichas: Parameters<typeof anioFichaCuidadosCriticos>[0][], seleccionado: FiltroAnio, hoy = new Date()) {
  const anios = new Set<number>([hoy.getFullYear()]);
  if (seleccionado !== "todos") anios.add(seleccionado);
  fichas.forEach(ficha => {
    const anio = anioFichaCuidadosCriticos(ficha);
    if (anio !== null) anios.add(anio);
  });
  return [...anios].sort((a, b) => b - a);
}

/**
 * Año con el que se acota la fecha de ingreso a su MES: el escrito, si ya es de
 * ese mes y no es futuro; si no, el del mes más reciente.
 */
export function anioParaFechaIngreso(mesIndice: number, valor: string, hoy = new Date()) {
  const partes = valor.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (partes && Number(partes[2]) - 1 === mesIndice) {
    const anio = Number(partes[1]);
    const pasado = anio < hoy.getFullYear() || (anio === hoy.getFullYear() && mesIndice <= hoy.getMonth());
    if (anio >= 2000 && pasado) return anio;
  }
  return anioMasRecienteDelMes(mesIndice, hoy);
}

/**
 * "0026-08-24" (el año escrito con dos dígitos en el calendario) → "2026-08-24".
 * Sin esto, JavaScript lo toma como 1926.
 */
export function completarAnioCorto(valor: string) {
  return /^00\d{2}-\d{2}-\d{2}$/.test(valor) ? `20${valor.slice(2)}` : valor;
}

/** Una fecha ya guardada se respeta hasta 3 años atrás: hay estancias muy largas. */
const ANIOS_ATRAS_YA_GUARDADA = 3;

/**
 * Fechas que la ficha no deja guardar: futuras, o escritas ahora con un año
 * anterior al pasado (pedido del usuario: dañan los indicadores).
 */
export function fechaFichaNoPermitida(valor: string, guardado = "", hoy = new Date()) {
  const partes = valor.match(/^(\d+)-(\d{2})-(\d{2})$/);
  if (!partes) return false;
  const anio = Number(partes[1]);
  const anioActual = hoy.getFullYear();
  if (anio < anioActual - (valor === guardado ? ANIOS_ATRAS_YA_GUARDADA : 1)) return true;
  const mesDia = `${String(hoy.getMonth() + 1).padStart(2, "0")}-${String(hoy.getDate()).padStart(2, "0")}`;
  return anio > anioActual || (anio === anioActual && `${partes[2]}-${partes[3]}` > mesDia);
}

/** Límites del calendario: desde el 1 de enero del año pasado hasta hoy. */
export function limitesFechaFicha(hoy = new Date()) {
  const mes = String(hoy.getMonth() + 1).padStart(2, "0");
  const dia = String(hoy.getDate()).padStart(2, "0");
  return { min: `${hoy.getFullYear() - 1}-01-01`, max: `${hoy.getFullYear()}-${mes}-${dia}` };
}

export function fechaCuidadosCriticos(value: unknown): Date | null {
  if (!value) return null;

  const timestamp = value as { toDate?: () => Date };
  if (typeof timestamp.toDate === "function") {
    const fechaTimestamp = timestamp.toDate();
    if (!Number.isNaN(fechaTimestamp.getTime())) {
      return normalizarFecha(fechaTimestamp);
    }
  }

  const texto = valorComoTexto(value).trim();
  if (!texto) return null;

  const fechaTexto = texto.split(/\s+/)[0];

  const iso = fechaTexto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) return fechaDesdePartes(Number(iso[1]), Number(iso[2]), Number(iso[3]));

  const local = fechaTexto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (local) {
    const anio = normalizarAnio(Number(local[3]));
    return fechaDesdePartes(anio, Number(local[2]), Number(local[1]));
  }

  const fecha = new Date(texto);
  return Number.isNaN(fecha.getTime()) ? null : normalizarFecha(fecha);
}

function normalizarAnio(anio: number) {
  return anio < 100 ? 2000 + anio : anio;
}

function fechaDesdePartes(anio: number, mes: number, dia: number) {
  const fecha = new Date(anio, mes - 1, dia);
  if (
    fecha.getFullYear() !== anio
    || fecha.getMonth() !== mes - 1
    || fecha.getDate() !== dia
  ) {
    return null;
  }
  return fecha;
}

function normalizarFecha(fecha: Date) {
  return new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
}
