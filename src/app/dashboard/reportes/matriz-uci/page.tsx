"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Search, Table2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { SERVICIOS_UCI, SERVICIOS_UCIN } from "@/lib/cuidadosCriticos";
import {
  consultarFichasCuidadosCriticos,
  getFichasCuidadosCriticosCache,
  queryFichasTodas,
} from "@/lib/fichasCuidadosCriticosQueries";
import { MESES_INDICADORES } from "@/lib/indicadoresCuidadosCriticos";
import {
  calcularMatrizDrive,
  columnaDrive,
  textoParaPegar,
  type FilaMatrizDrive,
  type UnidadMatrizDrive,
} from "@/lib/matrizDriveCuidadosCriticos";

const LIMITE_FICHAS = 5000;
const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100";
const MESES = MESES_INDICADORES.map(mes => mes.charAt(0) + mes.slice(1).toLowerCase());

export default function MatrizDriveUciPage() {
  const { profile, loading } = useAuth();

  if (loading || !profile) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (profile.role !== "admin") {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          Esta vista es solo para el administrador.
        </div>
      </div>
    );
  }

  // Misma clave que Indicadores UCI / UCIN: si ya se consultó allá, no se vuelve a leer.
  return <MatrizDrive clave={(anio: number) => `indicadores-cuidados-criticos:${anio}:${profile.role}:${profile.tipoMedico ?? "sin-tipo"}`} />;
}

function MatrizDrive({ clave }: { clave: (anio: number) => string }) {
  const hoy = new Date();
  const anioActual = hoy.getFullYear();
  // Por defecto el último mes cerrado, que es el que se suele digitar.
  const mesInicial = Math.max(hoy.getMonth(), 1);

  const [anio, setAnio] = useState(anioActual);
  const [unidad, setUnidad] = useState<UnidadMatrizDrive>("uci");
  const [servicio, setServicio] = useState("todos");
  const [desde, setDesde] = useState(mesInicial);
  const [hasta, setHasta] = useState(mesInicial);
  const [consulta, setConsulta] = useState(() => getFichasCuidadosCriticosCache(clave(anioActual)));
  const [consultando, setConsultando] = useState(false);
  const [copiado, setCopiado] = useState("");
  const [error, setError] = useState("");

  const servicios: readonly string[] = unidad === "uci" ? SERVICIOS_UCI : SERVICIOS_UCIN;
  // Meses que ya empezaron: los futuros no se muestran ni se copian como ceros.
  const mesesDisponibles = anio < anioActual ? 12 : anio === anioActual ? hoy.getMonth() + 1 : 0;
  const desdeValido = Math.min(desde, Math.max(mesesDisponibles, 1));
  const hastaValido = Math.min(Math.max(hasta, desdeValido), Math.max(mesesDisponibles, 1));
  // La hoja de Drive solo tiene filas del total de UCI, y es la de 2026.
  const vaAlDrive = unidad === "uci" && servicio === "todos" && anio === 2026;

  const bloques = useMemo(
    () => consulta ? calcularMatrizDrive(consulta.fichas, { anio, unidad, servicio }) : null,
    [anio, consulta, servicio, unidad],
  );

  const consultar = async () => {
    if (consultando) return;
    setConsultando(true);
    setError("");
    try {
      setConsulta(await consultarFichasCuidadosCriticos(clave(anio), [queryFichasTodas(LIMITE_FICHAS)]));
    } catch (e) {
      setError(`No se pudo consultar: ${e instanceof Error ? e.message : "error"}`);
    } finally {
      setConsultando(false);
    }
  };

  const copiar = async (id: string, filas: FilaMatrizDrive[]) => {
    setError("");
    try {
      await navigator.clipboard.writeText(textoParaPegar(filas, desdeValido, hastaValido));
      setCopiado(id);
      window.setTimeout(() => setCopiado(actual => actual === id ? "" : actual), 2500);
    } catch {
      setError("El navegador no permitió copiar. Haz clic en la página e inténtalo de nuevo.");
    }
  };

  const cambiarUnidad = (nueva: UnidadMatrizDrive) => {
    setUnidad(nueva);
    setServicio("todos");
    setCopiado("");
  };

  const rangoTexto = desdeValido === hastaValido
    ? MESES[desdeValido - 1]
    : `${MESES[desdeValido - 1]} a ${MESES[hastaValido - 1]}`;

  return (
    <div className="mx-auto max-w-[1500px] space-y-4 p-4 md:p-5">
      <header className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950">
          <Table2 size={19} className="text-blue-600 dark:text-blue-400" />
        </div>
        <div>
          <h1 className="font-heading text-xl font-bold text-slate-900 dark:text-slate-100">Matriz UCI para Drive</h1>
          <p className="text-xs text-slate-500">Copia los datos mensuales y pégalos en la hoja de Drive, pestaña Datos 2026.</p>
        </div>
      </header>

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[110px_170px_minmax(240px,1fr)_150px_150px_auto] dark:border-slate-800 dark:bg-slate-900">
        <label>
          <span className="mb-1 block text-xs font-semibold text-slate-500">Año</span>
          <input type="number" value={anio} onChange={event => setAnio(Number(event.target.value))} className={inputCls} />
        </label>
        <div>
          <span className="mb-1 block text-xs font-semibold text-slate-500">Área</span>
          <div className="flex rounded-lg border border-slate-300 bg-white p-1 text-xs font-semibold dark:border-slate-700 dark:bg-slate-950">
            {(["uci", "ucin"] as const).map(opcion => (
              <button
                key={opcion}
                type="button"
                aria-pressed={unidad === opcion}
                onClick={() => cambiarUnidad(opcion)}
                className={`flex-1 rounded-md px-3 py-1.5 ${unidad === opcion ? "bg-blue-600 text-white" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900"}`}
              >
                {opcion.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        <label>
          <span className="mb-1 block text-xs font-semibold text-slate-500">Servicio</span>
          <select value={servicio} onChange={event => { setServicio(event.target.value); setCopiado(""); }} className={inputCls}>
            <option value="todos">Total {unidad.toUpperCase()} (todos los servicios)</option>
            {servicios.map(item => <option key={item} value={item}>{item}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-slate-500">Copiar desde</span>
          <select
            value={desdeValido}
            onChange={event => {
              const mes = Number(event.target.value);
              setDesde(mes);
              if (hasta < mes) setHasta(mes);
              setCopiado("");
            }}
            className={inputCls}
          >
            {MESES.slice(0, Math.max(mesesDisponibles, 1)).map((nombre, indice) => <option key={nombre} value={indice + 1}>{nombre}</option>)}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-xs font-semibold text-slate-500">Hasta</span>
          <select value={hastaValido} onChange={event => { setHasta(Number(event.target.value)); setCopiado(""); }} className={inputCls}>
            {MESES.slice(0, Math.max(mesesDisponibles, 1)).map((nombre, indice) => (
              <option key={nombre} value={indice + 1} disabled={indice + 1 < desdeValido}>{nombre}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={consultar}
          disabled={consultando}
          className="inline-flex items-center justify-center gap-2 self-end rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <Search size={14} />
          {consultando ? "Consultando..." : consulta ? "Actualizar" : "Consultar"}
        </button>
      </section>

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950 dark:text-rose-300">{error}</p>
      )}
      {consulta && consulta.fichas.length >= LIMITE_FICHAS && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          La consulta llegó al tope de {LIMITE_FICHAS} fichas: los totales pueden estar incompletos.
        </p>
      )}

      {!bloques || mesesDisponibles === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-700">
          {!bloques ? "Presiona Consultar para calcular los datos." : "Ese año todavía no tiene meses que mostrar."}
        </p>
      ) : (
        <>
          {!vaAlDrive && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
              La hoja Datos 2026 lleva el total de UCI. Lo que estás viendo es otra selección: no lo pegues en las filas de UCI Adulto.
            </p>
          )}
          <p className="text-xs text-slate-500">
            Consultado: {consulta?.consultadoEn.toLocaleString("es-SV", { dateStyle: "short", timeStyle: "short" })}. Si después se completan fichas, presiona Actualizar antes de copiar.
          </p>
          {bloques.map((filas, indice) => {
            const id = `bloque-${indice}`;
            return (
              <section key={id} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-heading font-bold text-slate-900 dark:text-slate-100">Bloque {indice + 1} · {filas.length} filas</h2>
                    {vaAlDrive && (
                      <p className="text-xs text-slate-500">
                        En el Drive haz clic en la celda <strong className="text-blue-700 dark:text-blue-300">{columnaDrive(desdeValido)}{filas[0].fila}</strong> y pega con Ctrl+V.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => copiar(id, filas)}
                    className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-colors ${copiado === id ? "bg-emerald-600" : "bg-blue-600 hover:bg-blue-700"}`}
                  >
                    {copiado === id ? <Check size={15} /> : <Copy size={15} />}
                    {copiado === id ? "Copiado" : `Copiar bloque (${rangoTexto})`}
                  </button>
                </div>
                <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
                  <table className="w-full min-w-[1100px] table-fixed text-left text-xs">
                    <thead className="bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        <th className="sticky left-0 z-10 w-[400px] bg-slate-100 px-3 py-2 dark:bg-slate-800">Indicador</th>
                        {MESES.map((nombre, mes) => (
                          <th key={nombre} className={`px-2 py-2 text-right ${enRango(mes + 1, desdeValido, hastaValido) ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200" : ""}`}>
                            {nombre.slice(0, 3)}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filas.map(fila => {
                        const idFila = `fila-${fila.fila}`;
                        return (
                          <tr key={idFila} className="text-slate-700 dark:text-slate-300">
                            <td className="sticky left-0 z-10 bg-white px-3 py-1.5 dark:bg-slate-900">
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => copiar(idFila, [fila])}
                                  title={`Copiar esta fila (${rangoTexto})`}
                                  aria-label={`Copiar fila: ${fila.descriptor}`}
                                  className={`shrink-0 rounded-md border p-1.5 ${copiado === idFila ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-200 text-blue-700 hover:bg-blue-50 dark:border-slate-700 dark:text-blue-300 dark:hover:bg-blue-950"}`}
                                >
                                  {copiado === idFila ? <Check size={13} /> : <Copy size={13} />}
                                </button>
                                <span className="font-semibold">
                                  {fila.descriptor}
                                  {vaAlDrive && <span className="ml-1.5 font-mono text-[10px] font-normal text-slate-400">{columnaDrive(desdeValido)}{fila.fila}</span>}
                                </span>
                              </div>
                            </td>
                            {fila.valores.map((valor, mes) => (
                              <td key={mes} className={`px-2 py-1.5 text-right font-mono ${enRango(mes + 1, desdeValido, hastaValido) ? "bg-blue-50 font-bold text-slate-900 dark:bg-blue-950/50 dark:text-slate-100" : ""}`}>
                                {mes < mesesDisponibles ? valor : "—"}
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}

function enRango(mes: number, desde: number, hasta: number) {
  return mes >= desde && mes <= hasta;
}
