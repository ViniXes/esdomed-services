"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheckBig, Loader2, Pencil, UserMinus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { DateField } from "@/components/ui/DateField";
import { RUTA_BAJAS_SIS, gestionaSis } from "@/lib/accesoSis";
import { hoyElSalvador } from "@/lib/sisFormato";
import {
  FECHA_MINIMA_BAJA_SIS, NOMBRE_BAJA_MAX, TIPOS_USUARIO_SIS, diaAnterior, etiquetaTipoUsuario, fechaBajaTexto, fechaMaximaBajaRrhh,
  validarBaja, validarFechaBaja, validarFechaBajaRrhh, validarNombreBaja, validarTipoBaja, type BajaSis, type DatosBajaSis,
} from "@/lib/usuariosSisDeshabilitados";
import { ErrorSis, mensajeError, useSis } from "./api";
import {
  Aviso, Chip, Dialogo, Hero, Pasos, botonHeroSuave, botonPrimario, botonSecundario, botonTexto, entrada, inputCls, preguntaCls,
} from "./ui";

// Asistente para reportar que a un empleado se le dio de baja el usuario del
// SIS: nombre completo, tipo de usuario y las dos fechas de la baja (la de RRHH
// y la del SIS). Quién la reporta y cuándo los pone el servidor. Solo quien
// gestiona el SIS.

const RUTA = "/api/usuarios-sis-deshabilitados";
const PASOS = ["Empleado", "Tipo de usuario", "Fechas de baja", "Confirmar"];

/** "2026-12-03" → "jueves 3 de diciembre de 2026": leída así se nota un día equivocado. */
function fechaLarga(iso: string): string {
  return new Date(`${iso}T12:00:00`).toLocaleDateString("es-SV", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function ReportarBajaSis() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const gestiona = gestionaSis(profile?.role);
  const { llamar, listo } = useSis();

  const [paso, setPaso] = useState(1);
  const [nombre, setNombre] = useState("");
  const [tipoUsuario, setTipoUsuario] = useState("");
  const [fechaBajaRrhh, setFechaBajaRrhh] = useState("");
  const [fechaBaja, setFechaBaja] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [reportada, setReportada] = useState<DatosBajaSis | null>(null);
  const [previas, setPrevias] = useState<{ nombre: string; bajas: BajaSis[] } | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const arriba = useRef<HTMLDivElement>(null);
  const primeraVez = useRef(true);
  const llegadaAlResumen = useRef(0);
  const idNombre = useId();

  const hoy = hoyElSalvador();
  const ayer = diaAnterior(hoy);

  useEffect(() => {
    if (!loading && !gestiona) router.replace(RUTA_BAJAS_SIS);
  }, [loading, gestiona, router]);

  // Cada paso empieza arriba: en celular el anterior deja la vista a media página.
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    arriba.current?.scrollIntoView({ block: "start" });
  }, [paso]);

  // Si a esa persona ya se le reportó una baja se avisa: quizá es la misma.
  const nombreListo = paso > 1 ? nombre : "";
  useEffect(() => {
    if (!listo || !nombreListo) return;
    let vivo = true;
    llamar<{ bajas: BajaSis[] }>(`${RUTA}?nombre=${encodeURIComponent(nombreListo)}`)
      .then((r) => { if (vivo) setPrevias({ nombre: nombreListo, bajas: r.bajas.filter((b) => b.estado === "vigente") }); })
      .catch(() => { /* solo es una ayuda: no impide reportar */ });
    return () => { vivo = false; };
  }, [llamar, listo, nombreListo, vuelta]);
  const yaReportadas = previas && previas.nombre === nombreListo ? previas.bajas : [];

  if (loading || !gestiona) return null;

  /** Lo que falta en un paso, o "" si está completo. */
  const falta = (n: number): string => {
    const datos = n === 1 ? [validarNombreBaja(nombre)]
      : n === 2 ? [validarTipoBaja(tipoUsuario)]
      : n === 3 ? [validarFechaBajaRrhh(fechaBajaRrhh, hoy), validarFechaBaja(fechaBaja, hoy)]
      : [];
    for (const dato of datos) if (!dato.ok) return dato.error;
    return "";
  };

  const irA = (n: number) => {
    setError("");
    if (n === 4) llegadaAlResumen.current = Date.now();
    setPaso(n);
  };

  const normalizarNombre = () => {
    const valido = validarNombreBaja(nombre);
    if (valido.ok) setNombre(valido.nombre);
  };

  const siguiente = () => {
    const queFalta = falta(paso);
    if (queFalta) {
      setError(queFalta);
      return;
    }
    if (paso === 1) normalizarNombre();
    // Lo que ya está lleno (al corregir un dato desde el resumen) no se vuelve a preguntar.
    let destino = paso + 1;
    while (destino < 4 && !falta(destino)) destino += 1;
    irA(destino);
  };

  const reportar = async () => {
    // "Reportar baja" ocupa el sitio de "Siguiente": el segundo clic de un doble
    // clic caería aquí y reportaría sin haber visto el resumen. Una baja no se borra.
    if (Date.now() - llegadaAlResumen.current < 700) return;
    const valida = validarBaja({ nombre, tipoUsuario, fechaBajaRrhh, fechaBaja }, hoy);
    if (!valida.ok) {
      setPaso(valida.paso);
      setError(valida.error);
      return;
    }
    setGuardando(true);
    setError("");
    try {
      await llamar(RUTA, "POST", valida.datos);
      setReportada(valida.datos);
    } catch (e) {
      // Si el servidor rechazó un dato, se vuelve al paso de ese dato.
      const pasoDelError = e instanceof ErrorSis && typeof e.datos.paso === "number" ? e.datos.paso : 0;
      if (pasoDelError >= 1 && pasoDelError <= 3) setPaso(pasoDelError);
      setError(mensajeError(e, "No se pudo guardar la baja. Intenta de nuevo."));
    } finally {
      setGuardando(false);
    }
  };

  /** Otra baja: en blanco, o conservando tipo y fechas (varias personas del mismo grupo). */
  const otra = (conservar: boolean) => {
    setReportada(null);
    setNombre("");
    if (!conservar) {
      setTipoUsuario("");
      setFechaBajaRrhh("");
      setFechaBaja("");
    }
    setVuelta((v) => v + 1);
    irA(1);
  };

  const tipoElegido = etiquetaTipoUsuario(tipoUsuario);
  const elegirFecha = (poner: (fecha: string) => void) => (fecha: string) => { poner(fecha); setError(""); };
  // "La misma de RRHH" solo si esa fecha sirve para el SIS (no es futura) y no la dan ya Hoy o Ayer.
  const mismaDeRrhh = fechaBajaRrhh !== "" && fechaBajaRrhh <= hoy && fechaBajaRrhh !== hoy && fechaBajaRrhh !== ayer;

  return (
    <div ref={arriba} className="mx-auto max-w-5xl scroll-mt-4 space-y-5 p-4 md:p-6">
      <Hero icono={UserMinus} titulo="Reportar baja de SIS" pie={<Pasos pasos={PASOS} actual={paso} onIr={irA} />}>
        <Link prefetch={false} href={RUTA_BAJAS_SIS} className={botonHeroSuave}>
          <ArrowLeft size={15} aria-hidden="true" />Usuarios deshabilitados
        </Link>
      </Hero>

      <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm shadow-slate-900/5 md:p-8 dark:border-slate-800 dark:bg-slate-900">
        <div key={paso} className={`space-y-6 ${entrada}`}>
          {paso === 1 && (
            <>
              <Titulo>¿A quién se le dio de baja?</Titulo>
              <div>
                <label htmlFor={idNombre} className={preguntaCls}>Nombre completo del empleado</label>
                <input
                  id={idNombre}
                  autoFocus
                  value={nombre}
                  onChange={(e) => { setNombre(e.target.value); if (error) setError(""); }}
                  onBlur={normalizarNombre}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); siguiente(); } }}
                  maxLength={NOMBRE_BAJA_MAX}
                  autoComplete="off"
                  autoCapitalize="words"
                  spellCheck={false}
                  enterKeyHint="next"
                  aria-invalid={error ? true : undefined}
                  className={`${inputCls} max-w-xl`}
                />
              </div>
            </>
          )}

          {paso === 2 && (
            <>
              <div>
                <Titulo>¿Qué tipo de usuario tenía?</Titulo>
                <Contexto>{nombre}</Contexto>
              </div>
              <div role="radiogroup" aria-label="Tipo de usuario" className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {TIPOS_USUARIO_SIS.map((t) => {
                  const activo = tipoUsuario === t.value;
                  return (
                    <label
                      key={t.value}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm font-semibold transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-cyan-500 ${
                        activo
                          ? "border-blue-300 bg-blue-50 text-blue-900 shadow-sm shadow-blue-950/5 dark:border-blue-700 dark:bg-blue-950/35 dark:text-blue-100"
                          : "border-slate-200 bg-white text-slate-700 hover:border-blue-200 hover:bg-blue-50/50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-blue-800 dark:hover:bg-blue-950/20"
                      }`}
                    >
                      <input
                        type="radio"
                        name="tipo-usuario-sis"
                        value={t.value}
                        checked={activo}
                        onChange={() => { setTipoUsuario(t.value); if (error) setError(""); }}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`flex size-[1.125rem] shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                          activo ? "border-blue-600 dark:border-blue-300" : "border-slate-300 dark:border-slate-600"
                        }`}
                      >
                        {activo && <span className="size-2 rounded-full bg-blue-600 dark:bg-blue-300" />}
                      </span>
                      {t.label}
                    </label>
                  );
                })}
              </div>
            </>
          )}

          {paso === 3 && (
            <>
              <div>
                <Titulo>¿Cuándo se le dio de baja?</Titulo>
                <Contexto>{nombre} · {tipoElegido}</Contexto>
              </div>
              <PreguntaFecha
                etiqueta="Fecha de baja según RRHH"
                valor={fechaBajaRrhh}
                onChange={elegirFecha(setFechaBajaRrhh)}
                atajos={[{ texto: "Hoy", fecha: hoy }, { texto: "Ayer", fecha: ayer }]}
                minimo={FECHA_MINIMA_BAJA_SIS}
                maximo={fechaMaximaBajaRrhh(hoy)}
              />
              <PreguntaFecha
                etiqueta="Fecha de baja del SIS"
                valor={fechaBaja}
                onChange={elegirFecha(setFechaBaja)}
                atajos={[
                  { texto: "Hoy", fecha: hoy },
                  { texto: "Ayer", fecha: ayer },
                  ...(mismaDeRrhh ? [{ texto: "La misma de RRHH", fecha: fechaBajaRrhh }] : []),
                ]}
                minimo={FECHA_MINIMA_BAJA_SIS}
                maximo={hoy}
              />
            </>
          )}

          {paso === 4 && (
            <>
              <Titulo>Revisa antes de reportar</Titulo>
              <div className="overflow-hidden rounded-2xl border border-blue-200 bg-blue-50/60 dark:border-blue-900/60 dark:bg-blue-950/20">
                <div className="grid md:grid-cols-2 md:divide-x md:divide-blue-200/70 md:dark:divide-blue-900/50">
                  <Parte titulo="Empleado" onEditar={() => irA(1)}>
                    <p className="font-semibold text-slate-900 dark:text-slate-100">{nombre}</p>
                  </Parte>
                  <div className="border-t border-blue-200/70 md:border-t-0 dark:border-blue-900/50">
                    <Parte titulo="Tipo de usuario" onEditar={() => irA(2)}>
                      <p className="text-sm text-slate-800 dark:text-slate-200">{tipoElegido}</p>
                    </Parte>
                  </div>
                </div>
                <div className="grid border-t border-blue-200/70 md:grid-cols-2 md:divide-x md:divide-blue-200/70 dark:border-blue-900/50 md:dark:divide-blue-900/50">
                  <Parte titulo="Fecha de baja según RRHH" onEditar={() => irA(3)}>
                    <p className="text-sm text-slate-800 first-letter:uppercase dark:text-slate-200">{fechaLarga(fechaBajaRrhh)}</p>
                  </Parte>
                  <div className="border-t border-blue-200/70 md:border-t-0 dark:border-blue-900/50">
                    <Parte titulo="Fecha de baja del SIS" onEditar={() => irA(3)}>
                      <p className="text-sm text-slate-800 first-letter:uppercase dark:text-slate-200">{fechaLarga(fechaBaja)}</p>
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

        {paso > 1 && yaReportadas.length > 0 && (
          <div className="mt-6">
            <Aviso tipo="alerta">
              <p className="font-semibold">
                {yaReportadas.length === 1 ? "Esta persona ya tiene una baja reportada" : `Esta persona ya tiene ${yaReportadas.length} bajas reportadas`}
              </p>
              <ul className="mt-1 space-y-0.5">
                {yaReportadas.map((b) => (
                  <li key={b.id}>
                    {etiquetaTipoUsuario(b.tipoUsuario, b.tipoUsuarioEtiqueta)} · baja del SIS {fechaBajaTexto(b.fechaBaja)} · reportó {b.reportadoPorNombre || "—"}
                  </li>
                ))}
              </ul>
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
              {guardando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <UserMinus size={16} aria-hidden="true" />}
              {guardando ? "Reportando…" : "Reportar baja"}
            </button>
          )}
        </div>
      </div>

      {reportada && (
        <Dialogo etiqueta="Baja reportada">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10">
            <CircleCheckBig size={28} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-4 font-heading text-lg font-bold text-slate-900 dark:text-slate-100">Baja reportada</p>
          <p className="mt-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{reportada.nombre}</p>
          <p className="text-sm text-slate-600 dark:text-slate-300">{reportada.tipoUsuarioEtiqueta}</p>
          <p className="text-sm tabular-nums text-slate-600 dark:text-slate-300">
            RRHH {fechaBajaTexto(reportada.fechaBajaRrhh)} · SIS {fechaBajaTexto(reportada.fechaBaja)}
          </p>
          <div className="mt-5 space-y-2">
            <button type="button" data-foco-inicial onClick={() => otra(false)} className={`${botonPrimario} w-full`}>Reportar otra baja</button>
            <button type="button" onClick={() => otra(true)} className={`${botonSecundario} w-full`}>Otra con el mismo tipo y fechas</button>
            <Link
              prefetch={false}
              href={RUTA_BAJAS_SIS}
              className="inline-flex w-full items-center justify-center rounded-xl px-3 py-2 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Ver usuarios deshabilitados
            </Link>
          </div>
        </Dialogo>
      )}
    </div>
  );
}

function Titulo({ children }: { children: React.ReactNode }) {
  return <h2 className="font-heading text-xl font-bold text-slate-900 md:text-2xl dark:text-slate-100">{children}</h2>;
}

/** Una fecha del paso: atajos de un toque y el calendario para cualquier otro día. */
function PreguntaFecha({ etiqueta, valor, onChange, atajos, minimo, maximo }: {
  etiqueta: string;
  valor: string;
  onChange: (fecha: string) => void;
  atajos: { texto: string; fecha: string }[];
  /** Límites YYYY-MM-DD del calendario: los mismos que valida el servidor. */
  minimo: string;
  maximo: string;
}) {
  const id = useId();
  return (
    <div>
      <p id={id} className={preguntaCls}>{etiqueta}</p>
      <div className="flex flex-wrap items-center gap-2" role="group" aria-labelledby={id}>
        {atajos.map((a) => (
          <Chip key={a.texto} activo={valor === a.fecha} onClick={() => onChange(a.fecha)}>{a.texto}</Chip>
        ))}
        <div className="w-52">
          <DateField
            value={valor}
            onChange={onChange}
            ariaLabel={etiqueta}
            placeholder="Otra fecha"
            fromYear={Number(minimo.slice(0, 4))}
            toYear={Number(maximo.slice(0, 4))}
            minDate={new Date(`${minimo}T00:00:00`)}
            maxDate={new Date(`${maximo}T00:00:00`)}
          />
        </div>
      </div>
      {/* Leída con su día de la semana se nota una fecha equivocada. */}
      {valor && <p className="mt-2 text-sm text-slate-600 first-letter:uppercase dark:text-slate-300">{fechaLarga(valor)}</p>}
    </div>
  );
}

/** De quién se está hablando, bajo la pregunta de los pasos que siguen al nombre. */
function Contexto({ children }: { children: React.ReactNode }) {
  return <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{children}</p>;
}

/** Bloque del resumen, con la salida para corregirlo en su paso. */
function Parte({ titulo, onEditar, children }: { titulo: string; onEditar: () => void; children: React.ReactNode }) {
  return (
    <div className="px-4 py-3">
      <div className="mb-1 flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-blue-800 dark:text-blue-300">{titulo}</p>
        <button type="button" onClick={onEditar} className={botonTexto}><Pencil size={12} aria-hidden="true" />Cambiar</button>
      </div>
      {children}
    </div>
  );
}
