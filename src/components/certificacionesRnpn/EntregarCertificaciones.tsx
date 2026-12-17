"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheckBig, FileBadge, Loader2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ErrorSis, mensajeError, useDatosSis, useSis } from "@/components/sis/api";
import { Contexto, Parte, PreguntaFecha, Titulo, fechaLarga } from "@/components/sis/asistente";
import {
  Aviso, Chip, Dialogo, FilasCargando, Hero, Pasos, botonHeroSuave, botonPrimario, botonSecundario, botonTexto, botonTextoAnula,
  entrada, etiquetaCls, inputCls, preguntaCls,
} from "@/components/sis/ui";
import { usePacienteDeExpediente } from "@/components/unificaciones/usePacienteDeExpediente";
import { RUTA_CERTIFICACIONES, entregaCertificaciones, puedeCertificacion } from "@/lib/accesoCertificacionesRnpn";
import { nombrePropio } from "@/lib/consultaExterna/nombres";
import { hoyElSalvador } from "@/lib/sisFormato";
import { PACIENTE_MAX, normalizarExpediente, type PacienteDeExpediente } from "@/lib/unificacionesExpediente";
import { diaAnterior, fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import {
  DETALLE_MAX, FECHA_INICIO_CERTIFICACIONES, GRUPOS_CERTIFICACION, MAX_POR_ENTREGA, NUMERO_MAX, OBSERVACION_MAX, TIPOS_CERTIFICACION,
  nombreCertificacion, validarCertificacion, validarEntrega, validarFechaEntrega, validarPacienteCertificacion,
  type Certificacion, type DatosCertificacion,
} from "@/lib/certificacionesRnpn";

// Asistente de Trabajo Social: qué certificaciones del RNPN le entregó a ESDOMED.
// Una entrega puede llevar varias; cada una es un registro aparte, porque ESDOMED
// las confirma por separado. Con `corregir` abre una que sigue sin archivar: la
// corrige o, si ESDOMED no la recibió, la vuelve a entregar.

const RUTA_API = "/api/certificaciones-rnpn";
const PASOS = ["Paciente", "Certificación", "Fecha", "Confirmar"];
const EN_BLANCO: DatosCertificacion = { expediente: "", paciente: "", tipo: "", tipoDetalle: "", numero: "", observacion: "" };

/** Lo que responde la búsqueda de un expediente: el paciente y las que ya tiene. */
type PacienteConCertificaciones = PacienteDeExpediente & { certificaciones: Certificacion[] };

export function EntregarCertificaciones({ corregir }: { corregir: string }) {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const entrega = entregaCertificaciones(profile?.role);
  const { datos, sinDatos, error } = useDatosSis<{ certificacion: Certificacion }>(
    `${RUTA_API}/${encodeURIComponent(corregir)}`, "No se pudo cargar la certificación.", entrega && corregir !== "",
  );

  // Quien no entrega (ESDOMED con este enlace) va a la lista, que sí le sirve.
  useEffect(() => {
    if (!loading && !entrega) router.replace(RUTA_CERTIFICACIONES);
  }, [loading, entrega, router]);

  if (loading || !entrega) return null;
  if (!corregir) return <Asistente original={null} />;

  const original = datos?.certificacion;
  if (original && puedeCertificacion("corregir", profile?.role, original.estado)) return <Asistente original={original} />;
  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 md:p-6">
      <Hero icono={FileBadge} titulo="Corregir certificación">
        <Link prefetch={false} href={RUTA_CERTIFICACIONES} className={botonHeroSuave}>
          <ArrowLeft size={15} aria-hidden="true" />Certificaciones
        </Link>
      </Hero>
      {sinDatos
        ? <FilasCargando etiqueta="Cargando la certificación" filas={3} />
        : <Aviso tipo="error">{error || (original?.estado === "archivada" ? "ESDOMED ya la recibió y la archivó: no se puede corregir." : "Esta certificación está anulada.")}</Aviso>}
    </div>
  );
}

function Asistente({ original }: { original: Certificacion | null }) {
  const { profile } = useAuth();
  const { llamar } = useSis();
  const hoy = hoyElSalvador();
  const ayer = diaAnterior(hoy);
  const reentrega = original?.estado === "no_recibida";

  // Al corregir se empieza en el resumen: casi siempre cambia un solo dato.
  const [paso, setPaso] = useState(original ? 4 : 1);
  const [lista, setLista] = useState<DatosCertificacion[]>(original ? [soloDatos(original)] : []);
  /** Cuál de la lista se está llenando; igual a su largo si es una nueva. */
  const [indice, setIndice] = useState(0);
  const [borrador, setBorrador] = useState<DatosCertificacion>(original ? soloDatos(original) : EN_BLANCO);
  const [fecha, setFecha] = useState(original ? (reentrega ? hoy : original.fechaEntrega) : "");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [reportadas, setReportadas] = useState<DatosCertificacion[] | null>(null);
  const arriba = useRef<HTMLDivElement>(null);
  const primeraVez = useRef(true);
  const resumenVisto = useRef(false);
  const ids = useId();

  const busqueda = usePacienteDeExpediente<PacienteConCertificaciones>(borrador.expediente, true, `${RUTA_API}/paciente`);
  // El nombre es el de services; se escribe solo si no conoce el expediente.
  const nombre = busqueda.estado === "encontrado" && busqueda.paciente ? busqueda.paciente.nombre : borrador.paciente;
  const escribeNombre = busqueda.estado === "no_encontrado" || busqueda.estado === "error";
  const yaRegistradas = (busqueda.paciente?.certificaciones ?? []).filter((c) => c.id !== original?.id);
  const mismoTipo = borrador.tipo && borrador.tipo !== "otra" ? yaRegistradas.filter((c) => c.tipo === borrador.tipo) : [];
  const agregando = lista.length > 0 && indice === lista.length;

  // Cada paso empieza arriba: en celular el anterior deja la vista a media página.
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    arriba.current?.scrollIntoView({ block: "start" });
  }, [paso, indice]);

  // El botón final ocupa el sitio de "Siguiente": el segundo clic de un doble clic
  // lo reportaría sin haber visto el resumen, así que espera un momento.
  useEffect(() => {
    if (paso !== 4) return;
    const reloj = window.setTimeout(() => { resumenVisto.current = true; }, 700);
    return () => { window.clearTimeout(reloj); resumenVisto.current = false; };
  }, [paso]);

  const cambiar = (cambio: Partial<DatosCertificacion>) => {
    setBorrador((antes) => ({ ...antes, ...cambio }));
    if (error) setError("");
  };

  const irA = (n: number) => {
    setError("");
    setPaso(n);
  };

  const siguiente = () => {
    if (paso === 1) {
      if (!nombre && busqueda.estado === "buscando") {
        setError("Espera un momento: se está buscando el expediente.");
        return;
      }
      const valido = validarPacienteCertificacion(borrador.expediente, nombre);
      if (!valido.ok) {
        setError(valido.error);
        return;
      }
      // Escrito como lo valida el servidor, con el nombre que se está viendo.
      setBorrador({ ...borrador, expediente: valido.expediente, paciente: valido.paciente });
      irA(2);
      return;
    }
    if (paso === 2) {
      const valida = validarCertificacion({ ...borrador, paciente: nombre });
      if (!valida.ok) {
        setError(valida.error);
        if (valida.paso === 1) setPaso(1);
        return;
      }
      setLista([...lista.slice(0, indice), valida.datos, ...lista.slice(indice + 1)]);
      setBorrador(valida.datos);
      // La fecha es de toda la entrega: con una ya puesta no se vuelve a preguntar.
      irA(validarFechaEntrega(fecha, hoy).ok ? 4 : 3);
      return;
    }
    const valida = validarFechaEntrega(fecha, hoy);
    if (valida.ok) irA(4);
    else setError(valida.error);
  };

  /** Abre una de la lista en el paso de ese dato. */
  const editar = (i: number, n: number) => {
    setIndice(i);
    setBorrador(lista[i]);
    irA(n);
  };

  const agregar = (delMismoPaciente: boolean) => {
    const { expediente, paciente } = lista[lista.length - 1];
    setIndice(lista.length);
    setBorrador(delMismoPaciente ? { ...EN_BLANCO, expediente, paciente } : EN_BLANCO);
    irA(delMismoPaciente ? 2 : 1);
  };

  const quitar = (i: number) => {
    const quedan = lista.filter((_, j) => j !== i);
    setLista(quedan);
    setIndice(Math.max(0, quedan.length - 1));
    setBorrador(quedan[quedan.length - 1] ?? EN_BLANCO);
    setError("");
    if (quedan.length === 0) irA(1);
  };

  const reportar = async () => {
    if (!resumenVisto.current) return;
    const valida = validarEntrega({ fechaEntrega: fecha, certificaciones: lista }, hoy);
    if (!valida.ok) {
      if (valida.paso === 1 || valida.paso === 2) editar(valida.indice, valida.paso);
      else setPaso(valida.paso);
      setError(valida.error);
      return;
    }
    setGuardando(true);
    setError("");
    try {
      if (original) {
        await llamar(`${RUTA_API}/${encodeURIComponent(original.id)}`, "PATCH", {
          accion: "corregir", fechaEntrega: valida.fechaEntrega, certificacion: valida.certificaciones[0],
        });
      } else {
        await llamar(RUTA_API, "POST", { fechaEntrega: valida.fechaEntrega, certificaciones: valida.certificaciones });
      }
      setReportadas(valida.certificaciones);
    } catch (e) {
      // Si el servidor rechazó un dato, se vuelve al paso de ese dato.
      const { paso: pasoDelError, indice: cual } = e instanceof ErrorSis ? e.datos : {};
      if (pasoDelError === 3) setPaso(3);
      if ((pasoDelError === 1 || pasoDelError === 2) && lista[Number(cual ?? 0)]) editar(Number(cual ?? 0), pasoDelError);
      setError(mensajeError(e, "No se pudo guardar la entrega. Intenta de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  const otraEntrega = () => {
    setReportadas(null);
    setLista([]);
    setIndice(0);
    setBorrador(EN_BLANCO);
    setFecha("");
    irA(1);
  };

  const titulo = original ? (reentrega ? "Entregar de nuevo a ESDOMED" : "Corregir certificación") : "Reportar entrega a ESDOMED";
  const botonFinal = original && !reentrega ? "Guardar cambios" : "Reportar entrega";

  return (
    <div ref={arriba} className="mx-auto max-w-5xl scroll-mt-4 space-y-5 p-4 md:p-6">
      <Hero icono={FileBadge} titulo={titulo} pie={<Pasos pasos={PASOS} actual={paso} onIr={irA} />}>
        <Link prefetch={false} href={RUTA_CERTIFICACIONES} className={botonHeroSuave}>
          <ArrowLeft size={15} aria-hidden="true" />Certificaciones
        </Link>
      </Hero>

      {reentrega && (
        <Aviso tipo="alerta"><span className="font-semibold">ESDOMED no la recibió:</span> {original?.motivo}</Aviso>
      )}

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/5 md:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div key={`${paso}-${indice}`} className={`space-y-6 ${entrada}`}>
          {paso === 1 && (
            <>
              <Titulo>¿De qué paciente es?</Titulo>
              <div className="grid gap-5 md:grid-cols-2">
                <div className="min-w-0">
                  <label htmlFor={`${ids}-exp`} className={etiquetaCls}>Expediente</label>
                  <div className="relative">
                    <input
                      id={`${ids}-exp`}
                      autoFocus
                      value={borrador.expediente}
                      onChange={(e) => cambiar({ expediente: e.target.value, paciente: "" })}
                      onBlur={() => setBorrador((antes) => ({ ...antes, expediente: normalizarExpediente(antes.expediente) }))}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } }}
                      placeholder="12345-26"
                      maxLength={20}
                      autoComplete="off"
                      spellCheck={false}
                      enterKeyHint="next"
                      aria-describedby={`${ids}-dato`}
                      className={`${inputCls} pr-10 font-semibold tabular-nums placeholder:font-normal`}
                    />
                    {busqueda.estado === "buscando" && (
                      <Loader2 size={16} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-400" aria-hidden="true" />
                    )}
                  </div>
                  <div id={`${ids}-dato`} aria-live="polite" className="mt-2 min-h-10 text-sm">
                    {busqueda.estado === "encontrado" && busqueda.paciente && <DatosPaciente paciente={busqueda.paciente} />}
                    {busqueda.estado === "no_encontrado" && <p className="text-slate-600 dark:text-slate-300">No está en services. Escribe el nombre.</p>}
                    {busqueda.estado === "error" && <p className="text-slate-600 dark:text-slate-300">No se pudo buscar en services. Escribe el nombre.</p>}
                  </div>
                </div>
                {escribeNombre && (
                  <div className="min-w-0">
                    <label htmlFor={`${ids}-nombre`} className={etiquetaCls}>Nombre del paciente</label>
                    <input
                      id={`${ids}-nombre`}
                      value={borrador.paciente}
                      onChange={(e) => cambiar({ paciente: e.target.value })}
                      onBlur={() => setBorrador((antes) => ({ ...antes, paciente: antes.paciente.trim() ? nombrePropio(antes.paciente) : "" }))}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } }}
                      placeholder="Apellidos, Nombres"
                      maxLength={PACIENTE_MAX}
                      autoComplete="off"
                      autoCapitalize="words"
                      spellCheck={false}
                      enterKeyHint="next"
                      className={inputCls}
                    />
                  </div>
                )}
              </div>
              {busqueda.paciente?.descartado && (
                <Aviso tipo="alerta">
                  <p>
                    Este expediente se unificó con <span className="font-semibold tabular-nums">{busqueda.paciente.descartado.expedienteQueda}</span>. Regístrala con ese.
                  </p>
                  <button
                    type="button"
                    onClick={() => cambiar({ expediente: busqueda.paciente?.descartado?.expedienteQueda ?? "", paciente: "" })}
                    className={`${botonSecundario} mt-2 bg-white dark:bg-slate-900`}
                  >
                    Usar {busqueda.paciente.descartado.expedienteQueda}
                  </button>
                </Aviso>
              )}
            </>
          )}

          {paso === 2 && (
            <>
              <div>
                <Titulo>¿Qué certificación es?</Titulo>
                <Contexto>{nombre} · <span className="tabular-nums">{normalizarExpediente(borrador.expediente)}</span></Contexto>
              </div>
              <div className="space-y-4">
                {GRUPOS_CERTIFICACION.map((grupo) => (
                  <div key={grupo} role="group" aria-labelledby={`${ids}-${grupo}`}>
                    <p id={`${ids}-${grupo}`} className={etiquetaCls}>{grupo}</p>
                    <div className="flex flex-wrap gap-2">
                      {TIPOS_CERTIFICACION.filter((t) => t.grupo === grupo).map((t) => (
                        <Chip key={t.id} activo={borrador.tipo === t.id} onClick={() => cambiar({ tipo: t.id })}>{t.nombre}</Chip>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
              {borrador.tipo === "otra" && (
                <div>
                  <label htmlFor={`${ids}-detalle`} className={preguntaCls}>¿Cuál?</label>
                  <input
                    id={`${ids}-detalle`}
                    autoFocus
                    value={borrador.tipoDetalle}
                    onChange={(e) => cambiar({ tipoDetalle: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } }}
                    maxLength={DETALLE_MAX}
                    autoComplete="off"
                    enterKeyHint="next"
                    className={`${inputCls} max-w-xl`}
                  />
                </div>
              )}
              {mismoTipo.length > 0 && (
                <Aviso tipo="alerta">
                  <p className="font-semibold">Este paciente ya tiene una igual registrada</p>
                  {mismoTipo.map((c) => (
                    <p key={c.id}>
                      {nombreCertificacion(c)}{c.numero && `, N.º ${c.numero}`}: entregada el {fechaBajaTexto(c.fechaEntrega)}
                      {c.estado === "archivada" ? " y archivada." : c.estado === "no_recibida" ? "; ESDOMED no la recibió." : ", por confirmar."}
                    </p>
                  ))}
                </Aviso>
              )}
              <div className="grid gap-5 md:grid-cols-2">
                <div>
                  <label htmlFor={`${ids}-numero`} className={preguntaCls}>Número <Opcional /></label>
                  <input
                    id={`${ids}-numero`}
                    value={borrador.numero}
                    onChange={(e) => cambiar({ numero: e.target.value })}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } }}
                    maxLength={NUMERO_MAX}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    className={inputCls}
                  />
                </div>
                <div>
                  <label htmlFor={`${ids}-observacion`} className={preguntaCls}>Observación <Opcional /></label>
                  <textarea
                    id={`${ids}-observacion`}
                    value={borrador.observacion}
                    onChange={(e) => cambiar({ observacion: e.target.value })}
                    rows={2}
                    maxLength={OBSERVACION_MAX}
                    className={`${inputCls} resize-none`}
                  />
                </div>
              </div>
            </>
          )}

          {paso === 3 && (
            <>
              <Titulo>{lista.length > 1 ? "¿Cuándo las entregaste a ESDOMED?" : "¿Cuándo la entregaste a ESDOMED?"}</Titulo>
              <PreguntaFecha
                etiqueta="Fecha de entrega"
                valor={fecha}
                onChange={(f) => { setFecha(f); if (error) setError(""); }}
                atajos={[
                  { texto: "Hoy", fecha: hoy },
                  ...(ayer >= FECHA_INICIO_CERTIFICACIONES ? [{ texto: "Ayer", fecha: ayer }] : []),
                ]}
                minimo={FECHA_INICIO_CERTIFICACIONES}
                maximo={hoy}
              />
            </>
          )}

          {paso === 4 && (
            <>
              <Titulo>{original && !reentrega ? "Revisa antes de guardar" : "Revisa antes de reportar"}</Titulo>
              <div className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/20">
                <ul className="divide-y divide-blue-200/70 dark:divide-blue-900/50">
                  {lista.map((c, i) => (
                    <li key={i} className="flex flex-col gap-x-4 gap-y-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 text-sm">
                        <p className="break-words font-semibold text-slate-900 dark:text-slate-100">{nombreCertificacion(c)}</p>
                        <p className="break-words text-slate-700 dark:text-slate-200">{c.paciente} · <span className="tabular-nums">{c.expediente}</span></p>
                        {c.numero && <p className="text-slate-600 dark:text-slate-300">N.º {c.numero}</p>}
                        {c.observacion && <p className="break-words text-slate-600 dark:text-slate-300">{c.observacion}</p>}
                      </div>
                      <div className="-ml-2 flex shrink-0 flex-wrap gap-1 sm:ml-0">
                        <button type="button" onClick={() => editar(i, 1)} className={botonTexto}><Pencil size={12} aria-hidden="true" />Paciente</button>
                        <button type="button" onClick={() => editar(i, 2)} className={botonTexto}><Pencil size={12} aria-hidden="true" />Certificación</button>
                        {lista.length > 1 && (
                          <button type="button" onClick={() => quitar(i)} className={botonTextoAnula}><Trash2 size={12} aria-hidden="true" />Quitar</button>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
                <div className="border-t border-blue-200/70 dark:border-blue-900/50">
                  <Parte titulo="Fecha de entrega" onEditar={() => irA(3)}>
                    <p className="text-sm text-slate-800 first-letter:uppercase dark:text-slate-200">{fechaLarga(fecha)}</p>
                  </Parte>
                </div>
                <p className="border-t border-blue-200/70 px-4 py-3 text-sm text-slate-700 dark:border-blue-900/50 dark:text-slate-200">
                  Entrega <span className="font-semibold">{original && !reentrega ? original.entregadaPorNombre : profile?.nombre}</span>
                </p>
              </div>
              {!original && lista.length < MAX_POR_ENTREGA && (
                <div role="group" aria-labelledby={`${ids}-otra`}>
                  <p id={`${ids}-otra`} className={preguntaCls}>¿Entregaste otra?</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => agregar(true)} className={botonSecundario}><Plus size={15} aria-hidden="true" />Del mismo paciente</button>
                    <button type="button" onClick={() => agregar(false)} className={botonSecundario}><Plus size={15} aria-hidden="true" />De otro paciente</button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {error && <div className="mt-6"><Aviso tipo="error">{error}</Aviso></div>}

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-slate-200 pt-6 dark:border-slate-800">
          {/* A medio agregar otra se puede desistir sin perder las anteriores. */}
          {agregando ? (
            <button type="button" onClick={() => editar(lista.length - 1, 4)} className={botonAtras}>No agregar otra</button>
          ) : (
            <button type="button" onClick={() => irA(paso - 1)} disabled={paso === 1 || guardando} className={botonAtras}>
              <ArrowLeft size={16} aria-hidden="true" />Anterior
            </button>
          )}
          {paso < 4 ? (
            <button type="button" onClick={siguiente} className={`${botonPrimario} px-5`}>
              Siguiente<ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" onClick={() => void reportar()} disabled={guardando} className={`${botonPrimario} px-5`}>
              {guardando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
              {guardando ? "Guardando…" : botonFinal}
            </button>
          )}
        </div>
      </div>

      {reportadas && (
        <Dialogo etiqueta="Guardado">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <CircleCheckBig size={28} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-4 font-heading text-lg font-bold text-slate-900 dark:text-slate-100">
            {original && !reentrega ? "Certificación corregida" : "Entrega reportada"}
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {reportadas.length === 1
              ? <><span className="font-semibold text-slate-800 dark:text-slate-100">{nombreCertificacion(reportadas[0])}</span><br />{reportadas[0].paciente}</>
              : `${reportadas.length} certificaciones`}
          </p>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {reportadas.length === 1 ? "Queda pendiente hasta que ESDOMED la confirme." : "Quedan pendientes hasta que ESDOMED las confirme."}
          </p>
          <div className="mt-5 space-y-2">
            {!original && <button type="button" data-foco-inicial onClick={otraEntrega} className={`${botonPrimario} w-full`}>Reportar otra entrega</button>}
            <Link
              prefetch={false}
              href={RUTA_CERTIFICACIONES}
              className="inline-flex w-full items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Ver certificaciones
            </Link>
          </div>
        </Dialogo>
      )}
    </div>
  );
}

const botonAtras =
  "flex items-center gap-2 rounded-lg px-2 py-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 disabled:invisible dark:text-slate-300 dark:hover:text-white";

const soloDatos = ({ expediente, paciente, tipo, tipoDetalle, numero, observacion }: Certificacion): DatosCertificacion =>
  ({ expediente, paciente, tipo, tipoDetalle, numero, observacion });

const Opcional = () => <span className="font-normal text-slate-500 dark:text-slate-400">(opcional)</span>;

function DatosPaciente({ paciente }: { paciente: PacienteConCertificaciones }) {
  const datos = [
    paciente.dui && `DUI ${paciente.dui}`,
    paciente.nacimiento && `${paciente.dui ? "nació" : "Nació"} el ${fechaBajaTexto(paciente.nacimiento)}`,
  ].filter(Boolean).join(" · ");
  const n = paciente.certificaciones.length;
  return (
    <>
      <span className="block break-words font-semibold text-slate-900 dark:text-slate-100">{paciente.nombre}</span>
      {datos && <span className="block text-[13px] tabular-nums text-slate-600 dark:text-slate-300">{datos}</span>}
      {n > 0 && (
        <span className="block text-[13px] text-slate-600 dark:text-slate-300">
          Ya tiene {n === 1 ? "una registrada" : `${n} registradas`}: {paciente.certificaciones.map(nombreCertificacion).join(", ")}
        </span>
      )}
    </>
  );
}
