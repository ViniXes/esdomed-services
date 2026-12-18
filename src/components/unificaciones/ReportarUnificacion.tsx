"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheckBig, Loader2, Merge } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ErrorSis, mensajeError, useSis } from "@/components/sis/api";
import { Contexto, Parte, PreguntaFecha, Titulo, fechaLarga } from "@/components/sis/asistente";
import {
  Aviso, Dialogo, Hero, Pasos, botonHeroSuave, botonPrimario, entrada, etiquetaCls, inputCls, preguntaCls,
} from "@/components/sis/ui";
import { gestionaUnificaciones, rutaUnificaciones, veUnificaciones } from "@/lib/accesoUnificaciones";
import { nombrePropio } from "@/lib/consultaExterna/nombres";
import { hoyElSalvador } from "@/lib/sisFormato";
import { diaAnterior, fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import {
  FECHA_MINIMA_UNIFICACION, OBSERVACION_MAX, PACIENTE_MAX, normalizarExpediente, senalesDeOtraPersona, validarExpedientes,
  validarFechaUnificacion, validarPaciente, validarUnificacion, type DatosUnificacion, type PacienteDeExpediente,
} from "@/lib/unificacionesExpediente";
import { usePacienteDeExpediente, type BusquedaExpediente } from "./usePacienteDeExpediente";

// Asistente para reportar que en el SIS se unificaron dos expedientes de un mismo
// paciente: los dos números, cuál queda, a nombre de quién y cuándo se hizo.
// Quién la reporta y a qué hora los pone el servidor.

const RUTA_API = "/api/unificaciones-expediente";
const PASOS = ["Expedientes", "Cuál queda", "Fecha", "Confirmar"];

type Lado = "a" | "b";

export function ReportarUnificacion() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const gestiona = gestionaUnificaciones(profile?.role);
  const ruta = rutaUnificaciones(profile?.role);
  const { llamar } = useSis();

  const [paso, setPaso] = useState(1);
  const [textoA, setTextoA] = useState("");
  const [textoB, setTextoB] = useState("");
  const [queda, setQueda] = useState<Lado | "">("");
  // Lo que se escribió a mano; sin tocar, el nombre es el que services tiene.
  const [nombreEscrito, setNombreEscrito] = useState<string | null>(null);
  const [fecha, setFecha] = useState("");
  const [observacion, setObservacion] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [reportada, setReportada] = useState<DatosUnificacion | null>(null);
  const arriba = useRef<HTMLDivElement>(null);
  const primeraVez = useRef(true);
  const llegadaAlResumen = useRef(0);
  const idNombre = useId();
  const idObservacion = useId();

  const busquedaA = usePacienteDeExpediente(textoA, gestiona);
  const busquedaB = usePacienteDeExpediente(textoB, gestiona);

  const hoy = hoyElSalvador();
  const ayer = diaAnterior(hoy);

  useEffect(() => {
    if (!loading && !gestiona) router.replace(veUnificaciones(profile?.role) ? ruta : "/");
  }, [loading, gestiona, profile?.role, ruta, router]);

  // Cada paso empieza arriba: en celular el anterior deja la vista a media página.
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    arriba.current?.scrollIntoView({ block: "start" });
  }, [paso]);

  if (loading || !gestiona) return null;

  const expA = normalizarExpediente(textoA);
  const expB = normalizarExpediente(textoB);
  const lados: Record<Lado, { expediente: string; paciente: PacienteDeExpediente | null }> = {
    a: { expediente: expA, paciente: busquedaA.paciente },
    b: { expediente: expB, paciente: busquedaB.paciente },
  };
  const otro: Lado = queda === "a" ? "b" : "a";
  const expedienteQueda = queda ? lados[queda].expediente : "";
  const expedienteDescartado = queda ? lados[otro].expediente : "";
  // Manda el nombre del que queda; si services no lo conoce, el del otro.
  const nombreConocido = queda ? lados[queda].paciente?.nombre || lados[otro].paciente?.nombre || "" : "";
  const nombre = nombreEscrito ?? nombreConocido;
  const ingresadoConDescartado = queda ? lados[otro].paciente?.ingresoActivo ?? null : null;
  const senales = expA !== expB ? senalesDeOtraPersona(busquedaA.paciente, busquedaB.paciente) : [];

  /** Lo que falta en un paso, o "" si está completo. */
  const falta = (n: number): string => {
    if (n === 1) {
      const exps = validarExpedientes(textoA, textoB);
      if (!exps.ok) return exps.error;
      for (const { expediente, paciente } of Object.values(lados)) {
        if (paciente?.descartado) return `El expediente ${expediente} ya se descartó: se unificó con ${paciente.descartado.expedienteQueda}.`;
      }
      return "";
    }
    if (n === 2) {
      if (!queda) return "Elige cuál de los dos expedientes queda.";
      const valido = validarPaciente(nombre);
      return valido.ok ? "" : valido.error;
    }
    if (n === 3) {
      const valida = validarFechaUnificacion(fecha, hoy);
      return valida.ok ? "" : valida.error;
    }
    return "";
  };

  const irA = (n: number) => {
    setError("");
    if (n === 4) llegadaAlResumen.current = Date.now();
    setPaso(n);
  };

  const siguiente = () => {
    const queFalta = falta(paso);
    if (queFalta) {
      setError(queFalta);
      return;
    }
    // Lo que ya está lleno (al corregir un dato desde el resumen) no se vuelve a preguntar.
    let destino = paso + 1;
    while (destino < 4 && !falta(destino)) destino += 1;
    irA(destino);
  };

  /** Cambiar un número es otro par: lo que se eligió para el anterior ya no vale. */
  const escribirExpediente = (poner: (texto: string) => void) => (texto: string) => {
    poner(texto);
    setQueda("");
    setNombreEscrito(null);
    if (error) setError("");
  };

  const reportar = async () => {
    // "Reportar unificación" ocupa el sitio de "Siguiente": el segundo clic de un
    // doble clic caería aquí y la reportaría sin haber visto el resumen.
    if (Date.now() - llegadaAlResumen.current < 700) return;
    const valida = validarUnificacion({ expedienteQueda, expedienteDescartado, paciente: nombre, fechaUnificacion: fecha, observacion }, hoy);
    if (!valida.ok) {
      setPaso(valida.paso);
      setError(valida.error);
      return;
    }
    setGuardando(true);
    setError("");
    try {
      await llamar(RUTA_API, "POST", valida.datos);
      setReportada(valida.datos);
    } catch (e) {
      // Si el servidor rechazó un dato, se vuelve al paso de ese dato.
      const pasoDelError = e instanceof ErrorSis && typeof e.datos.paso === "number" ? e.datos.paso : 0;
      if (pasoDelError >= 1 && pasoDelError <= 3) setPaso(pasoDelError);
      setError(mensajeError(e, "No se pudo guardar la unificación. Intenta de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  const otraUnificacion = () => {
    setReportada(null);
    setTextoA("");
    setTextoB("");
    setQueda("");
    setNombreEscrito(null);
    setFecha("");
    setObservacion("");
    irA(1);
  };

  return (
    <div ref={arriba} className="mx-auto max-w-5xl scroll-mt-4 space-y-5 p-4 md:p-6">
      <Hero icono={Merge} titulo="Reportar unificación de expedientes" pie={<Pasos pasos={PASOS} actual={paso} onIr={irA} />}>
        <Link prefetch={false} href={ruta} className={botonHeroSuave}>
          <ArrowLeft size={15} aria-hidden="true" />Unificaciones
        </Link>
      </Hero>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/5 md:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div key={paso} className={`space-y-6 ${entrada}`}>
          {paso === 1 && (
            <>
              <Titulo>¿Cuáles son los dos expedientes?</Titulo>
              <div className="grid gap-5 md:grid-cols-2">
                <CampoExpediente etiqueta="Expediente A" texto={textoA} busqueda={busquedaA} autoFocus onChange={escribirExpediente(setTextoA)} onNormalizar={setTextoA} onEnter={siguiente} />
                <CampoExpediente etiqueta="Expediente B" texto={textoB} busqueda={busquedaB} onChange={escribirExpediente(setTextoB)} onNormalizar={setTextoB} onEnter={siguiente} />
              </div>
            </>
          )}

          {paso === 2 && (
            <>
              <Titulo>¿Cuál expediente queda?</Titulo>
              <div role="radiogroup" aria-label="Expediente que queda" className="grid gap-3 md:grid-cols-2">
                {(["a", "b"] as const).map((lado) => (
                  <OpcionExpediente
                    key={lado}
                    expediente={lados[lado].expediente}
                    paciente={lados[lado].paciente}
                    estado={queda === "" ? "sin_elegir" : queda === lado ? "queda" : "se_descarta"}
                    onElegir={() => { setQueda(lado); if (error) setError(""); }}
                  />
                ))}
              </div>
              {queda && (
                <div>
                  <label htmlFor={idNombre} className={preguntaCls}>Nombre del paciente</label>
                  <input
                    id={idNombre}
                    value={nombre}
                    onChange={(e) => { setNombreEscrito(e.target.value); if (error) setError(""); }}
                    onBlur={() => { if (nombreEscrito !== null) setNombreEscrito(nombreEscrito.trim() ? nombrePropio(nombreEscrito) : null); }}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } }}
                    placeholder="Apellidos, Nombres"
                    maxLength={PACIENTE_MAX}
                    autoComplete="off"
                    autoCapitalize="words"
                    spellCheck={false}
                    enterKeyHint="next"
                    className={`${inputCls} max-w-xl`}
                  />
                </div>
              )}
            </>
          )}

          {paso === 3 && (
            <>
              <div>
                <Titulo>¿Cuándo se unificó en el SIS?</Titulo>
                <Contexto>{nombre} · queda {expedienteQueda}, se descarta {expedienteDescartado}</Contexto>
              </div>
              <PreguntaFecha
                etiqueta="Fecha de la unificación"
                valor={fecha}
                onChange={(f) => { setFecha(f); if (error) setError(""); }}
                atajos={[{ texto: "Hoy", fecha: hoy }, { texto: "Ayer", fecha: ayer }]}
                minimo={FECHA_MINIMA_UNIFICACION}
                maximo={hoy}
              />
              <div>
                <label htmlFor={idObservacion} className={preguntaCls}>
                  Observación <span className="font-normal text-slate-500 dark:text-slate-400">(opcional)</span>
                </label>
                <textarea
                  id={idObservacion}
                  value={observacion}
                  onChange={(e) => setObservacion(e.target.value)}
                  rows={2}
                  maxLength={OBSERVACION_MAX}
                  className={`${inputCls} max-w-xl resize-none`}
                />
              </div>
            </>
          )}

          {paso === 4 && (
            <>
              <Titulo>Revisa antes de reportar</Titulo>
              <div className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/20">
                <div className="grid md:grid-cols-2 md:divide-x md:divide-blue-200/70 md:dark:divide-blue-900/50">
                  <Parte titulo="Expediente que queda" onEditar={() => irA(2)}>
                    <p className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{expedienteQueda}</p>
                  </Parte>
                  <div className="border-t border-blue-200/70 md:border-t-0 dark:border-blue-900/50">
                    <Parte titulo="Expediente que se descarta" onEditar={() => irA(2)}>
                      <p className="text-lg font-medium tabular-nums text-slate-600 dark:text-slate-300">{expedienteDescartado}</p>
                    </Parte>
                  </div>
                </div>
                <div className="grid border-t border-blue-200/70 md:grid-cols-2 md:divide-x md:divide-blue-200/70 dark:border-blue-900/50 md:dark:divide-blue-900/50">
                  <Parte titulo="Paciente" onEditar={() => irA(2)}>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{nombre}</p>
                  </Parte>
                  <div className="border-t border-blue-200/70 md:border-t-0 dark:border-blue-900/50">
                    <Parte titulo="Fecha de la unificación" onEditar={() => irA(3)}>
                      <p className="text-sm text-slate-800 first-letter:uppercase dark:text-slate-200">{fechaLarga(fecha)}</p>
                      {observacion.trim() && <p className="mt-1 break-words text-sm text-slate-600 dark:text-slate-300">{observacion.trim()}</p>}
                    </Parte>
                  </div>
                </div>
                <p className="border-t border-blue-200/70 px-4 py-3 text-sm text-slate-700 dark:border-blue-900/50 dark:text-slate-200">
                  Reporta <span className="font-semibold">{profile?.nombre}</span>
                </p>
              </div>
            </>
          )}
        </div>

        {senales.length > 0 && (
          <div className="mt-6">
            <Aviso tipo="alerta">
              <p className="font-semibold">Revisa que sea el mismo paciente</p>
              <p>{senales.join(" ")}</p>
              <ul className="mt-1 space-y-0.5">
                {Object.values(lados).map(({ expediente, paciente }) => (
                  <li key={expediente}>
                    <span className="font-semibold tabular-nums">{expediente}</span> {paciente?.nombre}{paciente?.dui && ` · DUI ${paciente.dui}`}
                  </li>
                ))}
              </ul>
            </Aviso>
          </div>
        )}

        {paso > 1 && ingresadoConDescartado && (
          <div className="mt-6">
            <Aviso tipo="alerta">
              El paciente está ingresado con el expediente que se descarta ({expedienteDescartado}
              {ingresadoConDescartado.servicio && `, ${ingresadoConDescartado.servicio}`}). Su ingreso sigue con ese número en services;
              al importar ingresados se actualiza ese mismo y no se crea otro.
            </Aviso>
          </div>
        )}

        {error && <div className="mt-6"><Aviso tipo="error">{error}</Aviso></div>}

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-slate-200 pt-6 dark:border-slate-800">
          <button
            type="button"
            onClick={() => irA(paso - 1)}
            disabled={paso === 1 || guardando}
            className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 disabled:invisible dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft size={16} aria-hidden="true" />Anterior
          </button>
          {paso < 4 ? (
            <button type="button" onClick={siguiente} className={`${botonPrimario} px-5`}>
              Siguiente<ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" onClick={() => void reportar()} disabled={guardando} className={`${botonPrimario} px-5`}>
              {guardando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Merge size={16} aria-hidden="true" />}
              {guardando ? "Reportando…" : "Reportar unificación"}
            </button>
          )}
        </div>
      </div>

      {reportada && (
        <Dialogo etiqueta="Unificación reportada">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <CircleCheckBig size={28} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-4 font-heading text-lg font-bold text-slate-900 dark:text-slate-100">Unificación reportada</p>
          <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{reportada.paciente}</p>
          <p className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
            Queda {reportada.expedienteQueda} · se descarta {reportada.expedienteDescartado}
          </p>
          <p className="text-sm tabular-nums text-slate-600 dark:text-slate-300">{fechaBajaTexto(reportada.fechaUnificacion)}</p>
          <div className="mt-5 space-y-2">
            <button type="button" data-foco-inicial onClick={otraUnificacion} className={`${botonPrimario} w-full`}>Reportar otra</button>
            <Link
              prefetch={false}
              href={ruta}
              className="inline-flex w-full items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Ver el listado
            </Link>
          </div>
        </Dialogo>
      )}
    </div>
  );
}

/** Uno de los dos números, con lo que services sabe de él. */
function CampoExpediente({ etiqueta, texto, busqueda, autoFocus, onChange, onNormalizar, onEnter }: {
  etiqueta: string;
  texto: string;
  busqueda: BusquedaExpediente;
  autoFocus?: boolean;
  onChange: (texto: string) => void;
  /** Solo arregla cómo se escribió ("1234526" → "12345-26", "t-60355" → "T60355"): no cambia de expediente. */
  onNormalizar: (texto: string) => void;
  onEnter: () => void;
}) {
  const id = useId();
  const { estado, paciente } = busqueda;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={etiquetaCls}>{etiqueta}</label>
      <div className="relative">
        <input
          id={id}
          autoFocus={autoFocus}
          value={texto}
          onChange={(e) => onChange(e.target.value)}
          onBlur={() => onNormalizar(normalizarExpediente(texto))}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onEnter(); } }}
          placeholder="12345-26 o T60355"
          maxLength={20}
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="next"
          aria-describedby={`${id}-dato`}
          className={`${inputCls} pr-10 font-semibold tabular-nums placeholder:font-normal`}
        />
        {estado === "buscando" && (
          <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />
        )}
      </div>
      <div id={`${id}-dato`} aria-live="polite" className="mt-2 min-h-10 text-sm">
        {estado === "no_encontrado" && <p className="text-slate-600 dark:text-slate-300">No está en services. El nombre se escribe en el paso siguiente.</p>}
        {estado === "error" && <p className="text-slate-600 dark:text-slate-300">No se pudo buscar en services. Puedes seguir y escribir el nombre.</p>}
        {paciente && estado === "encontrado" && <DatosPaciente paciente={paciente} conFuente />}
        {paciente?.descartado && (
          <p className="mt-1 font-medium text-rose-700 dark:text-rose-300">
            Ya se descartó: se unificó con {paciente.descartado.expedienteQueda} el {fechaBajaTexto(paciente.descartado.fechaUnificacion)}.
          </p>
        )}
      </div>
    </div>
  );
}

function DatosPaciente({ paciente, conFuente = false }: { paciente: PacienteDeExpediente; conFuente?: boolean }) {
  const datos = [
    paciente.dui && `DUI ${paciente.dui}`,
    paciente.nacimiento && `${paciente.dui ? "nació" : "Nació"} el ${fechaBajaTexto(paciente.nacimiento)}`,
    conFuente && paciente.fuente,
  ].filter(Boolean).join(" · ");
  return (
    <>
      <span className="block break-words font-semibold text-slate-900 dark:text-slate-100">{paciente.nombre}</span>
      {datos && <span className="block text-[13px] tabular-nums text-slate-600 dark:text-slate-300">{datos}</span>}
      {paciente.ingresoActivo && (
        <span className="block text-[13px] text-slate-600 dark:text-slate-300">
          Ingresado{paciente.ingresoActivo.servicio && ` en ${paciente.ingresoActivo.servicio}`}
          {paciente.ingresoActivo.cama && `, cama ${paciente.ingresoActivo.cama}`}
        </span>
      )}
    </>
  );
}

function OpcionExpediente({ expediente, paciente, estado, onElegir }: {
  expediente: string;
  paciente: PacienteDeExpediente | null;
  estado: "sin_elegir" | "queda" | "se_descarta";
  onElegir: () => void;
}) {
  const activo = estado === "queda";
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-500 ${
        activo
          ? "border-blue-300 bg-blue-50 shadow-sm shadow-blue-950/5 dark:border-blue-700 dark:bg-blue-950/35"
          : "border-slate-200 bg-white hover:border-blue-200 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-blue-800 dark:hover:bg-blue-950/20"
      }`}
    >
      <input type="radio" name="expediente-que-queda" value={expediente} checked={activo} onChange={onElegir} className="sr-only" />
      <span
        aria-hidden="true"
        className={`mt-1 flex size-[1.125rem] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
          activo ? "border-blue-600 dark:border-blue-300" : "border-slate-300 dark:border-slate-600"
        }`}
      >
        {activo && <span className="size-2 rounded-full bg-blue-600 dark:bg-blue-300" />}
      </span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3">
          <span className="text-lg font-bold tabular-nums text-slate-900 dark:text-slate-100">{expediente}</span>
          {estado !== "sin_elegir" && (
            <span className={`text-xs font-semibold ${activo ? "text-blue-800 dark:text-blue-200" : "text-slate-500 dark:text-slate-400"}`}>
              {activo ? "Queda" : "Se descarta"}
            </span>
          )}
        </span>
        {paciente?.nombre
          ? <DatosPaciente paciente={paciente} />
          : <span className="text-slate-600 dark:text-slate-300">No está en services</span>}
      </span>
    </label>
  );
}
