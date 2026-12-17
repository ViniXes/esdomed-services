"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, CircleCheckBig, Loader2, Send, UserPlus } from "lucide-react";
import { ListaConBusqueda, type OpcionLista } from "@/components/consultaExterna/ListaConBusqueda";
import { useServicios } from "@/contexts/ServiciosContext";
import { normalizarDui } from "@/lib/dui";
import {
  CARGOS_USUARIO_SIS, ESPECIALIDADES_SIS, JEFATURAS_SIS, RESPUESTAS_SI_NO, SERVICIOS_EXTRA_SIS, TIPOS_DOCUMENTO_SIS,
  normalizarNombrePersona,
} from "@/lib/solicitudesUsuarioSis";
import {
  PASOS_CON_DATOS, SOLICITUD_SIS_VACIA, faltaEnPaso, faltaEnSolicitud, leerSolicitudSis, llevaEspecialidad,
  palabrasDeEspecialidad, palabrasDeServicio, type CampoSolicitudSis, type DatosSolicitudSis, type FaltaSolicitudSis,
} from "@/lib/solicitudUsuarioSisValidacion";
import { OpcionRadio, Parte, Titulo } from "./asistente";
import { Aviso, Dato, Hero, Pasos, botonPrimario, entrada, inputCls, preguntaCls, tarjeta } from "./ui";

// Solicitud pública de usuario SIS (sin cuenta, desde la pantalla de inicio de
// sesión): datos personales → puesto → servicio y jefatura → confirmar. Las
// listas largas se buscan escribiendo.

const PASOS = ["Tus datos", "Tu puesto", "Asignación", "Confirmar"];
const CONFIRMAR = PASOS_CON_DATOS + 1;

const CARGOS: OpcionLista[] = CARGOS_USUARIO_SIS.map((c) => ({ valor: c.value, etiqueta: c.label }));
const ESPECIALIDADES: OpcionLista[] = ESPECIALIDADES_SIS.map((e) => ({ valor: e, etiqueta: e, buscar: palabrasDeEspecialidad(e) }));
// Se busca igual por el nombre de la jefatura que por su cargo.
const JEFATURAS: OpcionLista[] = JEFATURAS_SIS.map((j) => ({ valor: j.nombre, etiqueta: j.nombre, detalle: j.cargo, buscar: j.cargo }));

const etiquetaDe = (opciones: readonly { value: string; label: string }[], valor: string) =>
  opciones.find((o) => o.value === valor)?.label ?? "";

const casilla = `${inputCls} aria-invalid:border-rose-500 aria-invalid:ring-2 aria-invalid:ring-rose-500/20`;

export function SolicitarUsuarioSis() {
  const vistaPrevia = useSearchParams().get("vista") === "confirmacion";
  const [enviada, setEnviada] = useState(false);

  return (
    <div className="min-h-dvh bg-slate-100 dark:bg-slate-950">
      <div className="mx-auto max-w-3xl space-y-4 p-4 sm:space-y-5 sm:py-8">
        <header className="flex items-center justify-between gap-4">
          <Image
            src="/logo_hnes.png"
            alt="Hospital Nacional El Salvador"
            width={130}
            height={65}
            className="h-12 w-auto object-contain sm:h-16 dark:opacity-90 dark:brightness-0 dark:invert"
            priority
          />
          <Link
            prefetch={false}
            href="/login"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-slate-600 transition-colors hover:bg-white hover:text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-cyan-300"
          >
            <ArrowLeft size={16} aria-hidden="true" />Volver
          </Link>
        </header>
        {enviada || vistaPrevia ? <Registrada /> : <Asistente onEnviada={() => setEnviada(true)} />}
      </div>
    </div>
  );
}

function Registrada() {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    window.scrollTo({ top: 0 });
    titulo.current?.focus({ preventScroll: true });
  }, []);
  return (
    <section className={`${tarjeta} px-5 py-10 text-center sm:px-8 ${entrada}`}>
      <div className="mx-auto flex size-14 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10">
        <CircleCheckBig size={28} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
      </div>
      <h1 ref={titulo} tabIndex={-1} className="mt-4 font-heading text-xl font-bold text-slate-900 outline-none dark:text-slate-100">Solicitud registrada</h1>
      <div className="mx-auto mt-5 max-w-md text-left">
        <Aviso tipo="alerta">
          <p className="font-semibold">Siguiente paso</p>
          <p className="mt-1 leading-relaxed">Acércate a ESDOMED para finalizar con la creación de tu usuario.</p>
        </Aviso>
      </div>
      <Link prefetch={false} href="/login" className={`${botonPrimario} mt-6 w-full max-w-md`}>
        <ArrowLeft size={16} aria-hidden="true" />Volver al inicio de sesión
      </Link>
    </section>
  );
}

function Asistente({ onEnviada }: { onEnviada: () => void }) {
  const { servicios, loading: cargandoServicios } = useServicios();
  const [paso, setPaso] = useState(1);
  const [form, setForm] = useState<DatosSolicitudSis>(SOLICITUD_SIS_VACIA);
  const [falta, setFalta] = useState<FaltaSolicitudSis | null>(null);
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const formulario = useRef<HTMLFormElement>(null);
  const primeraVez = useRef(true);
  const llegadaAlResumen = useRef(0);
  const base = useId();

  const opcionesServicio = useMemo<OpcionLista[]>(
    () => [...SERVICIOS_EXTRA_SIS, ...servicios].map((s) => ({ valor: s, etiqueta: s, buscar: palabrasDeServicio(s) })),
    [servicios],
  );

  // Cada paso empieza arriba: en celular el anterior deja la vista a media página.
  useEffect(() => {
    if (primeraVez.current) { primeraVez.current = false; return; }
    formulario.current?.scrollIntoView({ block: "start" });
  }, [paso]);

  // Lo que falta se dice bajo su campo, y se trae a la vista si quedó fuera.
  useEffect(() => {
    if (falta) document.getElementById(`${base}-${falta.campo}-campo`)?.scrollIntoView({ block: "nearest" });
  }, [falta, base]);

  const poner = (cambios: Partial<DatosSolicitudSis>) => {
    setForm((previo) => ({ ...previo, ...cambios }));
    if (falta && falta.campo in cambios) setFalta(null);
    if (error) setError("");
  };

  const irA = (n: number) => {
    setFalta(null);
    setError("");
    if (n === CONFIRMAR) llegadaAlResumen.current = Date.now();
    setPaso(n);
  };

  const corregir = (f: FaltaSolicitudSis) => {
    setPaso(f.paso);
    setFalta(f);
  };

  const siguiente = () => {
    const datos = leerSolicitudSis({ ...form });
    const loQueFalta = faltaEnPaso(datos, paso);
    if (loQueFalta) { setFalta(loQueFalta); return; }
    setForm(datos);
    // Lo que ya está lleno (al corregir un dato desde el resumen) no se vuelve a preguntar.
    let destino = paso + 1;
    while (destino < CONFIRMAR && !faltaEnPaso(datos, destino)) destino += 1;
    irA(destino);
  };

  const enviar = async () => {
    // "Enviar solicitud" ocupa el sitio de "Siguiente": el segundo clic de un
    // doble clic caería aquí y enviaría sin haber visto el resumen.
    if (enviando || Date.now() - llegadaAlResumen.current < 700) return;
    const loQueFalta = faltaEnSolicitud(form);
    if (loQueFalta) { corregir(loQueFalta); return; }
    setEnviando(true);
    setError("");
    try {
      const res = await fetch("/api/solicitudes-usuarios-sis", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form),
      });
      if (res.ok) { onEnviada(); return; }
      const datos = await res.json().catch(() => ({})) as Partial<FaltaSolicitudSis>;
      const mensaje = datos.error || "No se pudo enviar la solicitud. Intenta de nuevo.";
      // Si el servidor rechazó un dato, se vuelve al paso de ese dato.
      if (datos.paso && datos.campo) corregir({ paso: datos.paso, campo: datos.campo, error: mensaje });
      else setError(mensaje);
    } catch {
      setError("No se pudo enviar la solicitud. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  };

  const alEnviarFormulario = (e: FormEvent) => {
    e.preventDefault();
    if (paso < CONFIRMAR) siguiente();
    else void enviar();
  };

  /** Lo que comparten todos los campos: su id, su error y cómo se enlazan. */
  const campo = (nombre: CampoSolicitudSis) => ({
    id: `${base}-${nombre}`,
    error: falta?.campo === nombre ? falta.error : "",
  });
  const marcas = (nombre: CampoSolicitudSis) => ({
    id: `${base}-${nombre}`,
    "aria-invalid": falta?.campo === nombre || undefined,
    "aria-describedby": `${base}-${nombre}-nota`,
  });
  const lista = (nombre: CampoSolicitudSis) => ({
    id: `${base}-${nombre}`,
    entradaCls: casilla,
    invalido: falta?.campo === nombre,
    descritoPor: `${base}-${nombre}-nota`,
  });

  const esDui = form.tipoDocumento === "dui";
  const documento = etiquetaDe(TIPOS_DOCUMENTO_SIS, form.tipoDocumento);
  const conEspecialidad = llevaEspecialidad(form.cargo);
  const cargoJefatura = JEFATURAS_SIS.find((j) => j.nombre === form.autorizadoPor)?.cargo;

  return (
    <>
      <Hero
        icono={UserPlus}
        titulo="Solicitud de usuario SIS"
        dato="Hospital Nacional El Salvador"
        pie={<Pasos pasos={PASOS} actual={paso} onIr={irA} />}
      />

      <form ref={formulario} onSubmit={alEnviarFormulario} noValidate className={`${tarjeta} scroll-mt-4 p-5 sm:p-8`}>
        <div key={paso} className={`space-y-6 ${entrada}`}>
          {paso === 1 && (
            <>
              <Titulo>¿A nombre de quién será el usuario?</Titulo>
              <Campo {...campo("nombre")} etiqueta="Nombre completo según DUI o documento" nota="Escríbelo exactamente como aparece en el DUI o documento de identidad.">
                <input
                  {...marcas("nombre")}
                  value={form.nombre}
                  onChange={(e) => poner({ nombre: e.target.value })}
                  onBlur={(e) => setForm((previo) => ({ ...previo, nombre: normalizarNombrePersona(e.target.value) }))}
                  maxLength={120}
                  autoComplete="name"
                  autoCapitalize="words"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="Nombres y apellidos completos"
                  className={casilla}
                />
              </Campo>
              <Grupo {...campo("tipoDocumento")} etiqueta="Tipo de documento">
                <div className="grid gap-2 sm:grid-cols-3">
                  {TIPOS_DOCUMENTO_SIS.map((t) => (
                    <OpcionRadio
                      key={t.value}
                      grupo={`${base}-tipoDocumento`}
                      valor={t.value}
                      activo={form.tipoDocumento === t.value}
                      // Otro documento lleva otro número.
                      onElegir={() => poner({ tipoDocumento: t.value, numeroDocumento: "" })}
                    >
                      {t.label}
                    </OpcionRadio>
                  ))}
                </div>
              </Grupo>
              {form.tipoDocumento && (
                <Campo {...campo("numeroDocumento")} etiqueta={esDui ? "Número de DUI" : `Número de ${documento.toLowerCase()}`}>
                  <input
                    {...marcas("numeroDocumento")}
                    value={form.numeroDocumento}
                    onChange={(e) => poner({ numeroDocumento: esDui ? normalizarDui(e.target.value) : e.target.value.toUpperCase() })}
                    inputMode={esDui ? "numeric" : "text"}
                    maxLength={40}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    placeholder={esDui ? "00000000-0" : undefined}
                    className={`${casilla} sm:max-w-xs`}
                  />
                </Campo>
              )}
              <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
                <Campo {...campo("correo")} etiqueta="Correo electrónico">
                  <input
                    {...marcas("correo")}
                    type="email"
                    value={form.correo}
                    onChange={(e) => poner({ correo: e.target.value })}
                    maxLength={120}
                    autoComplete="email"
                    enterKeyHint="next"
                    placeholder="nombre@correo.com"
                    className={casilla}
                  />
                </Campo>
                <Campo {...campo("telefono")} etiqueta="Teléfono">
                  <input
                    {...marcas("telefono")}
                    type="tel"
                    value={form.telefono}
                    onChange={(e) => poner({ telefono: e.target.value.replace(/\D/g, "").slice(0, 8) })}
                    autoComplete="tel-national"
                    enterKeyHint="next"
                    placeholder="00000000"
                    className={casilla}
                  />
                </Campo>
              </div>
            </>
          )}

          {paso === 2 && (
            <>
              <Titulo>¿Cuál es tu puesto?</Titulo>
              <Campo {...campo("cargo")} etiqueta="Tipo de empleado">
                <ListaConBusqueda
                  {...lista("cargo")}
                  opciones={CARGOS}
                  valor={form.cargo}
                  onChange={(cargo) => poner({ cargo, ...(llevaEspecialidad(cargo) ? {} : { especialidad: "" }) })}
                  placeholder="Escribe para buscar…"
                />
              </Campo>
              <Campo {...campo("numeroJunta")} etiqueta="Número de junta médica o registro profesional" opcional="si aplica">
                <input
                  {...marcas("numeroJunta")}
                  value={form.numeroJunta}
                  onChange={(e) => poner({ numeroJunta: e.target.value.toUpperCase() })}
                  maxLength={50}
                  autoComplete="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="Ej. 19711"
                  className={`${casilla} sm:max-w-xs`}
                />
              </Campo>
              <div className="grid gap-x-5 gap-y-6 sm:grid-cols-2">
                {([["esResidente", "¿Eres médico residente?"], ["yaTuvoUsuario", "¿Ya has tenido usuario en SIS?"]] as const).map(([nombre, pregunta]) => (
                  <Grupo key={nombre} {...campo(nombre)} etiqueta={pregunta}>
                    <div className="grid grid-cols-2 gap-2">
                      {RESPUESTAS_SI_NO.map((r) => (
                        <OpcionRadio
                          key={r.value}
                          grupo={`${base}-${nombre}`}
                          valor={r.value}
                          activo={form[nombre] === r.value}
                          onElegir={() => poner({ [nombre]: r.value })}
                        >
                          {r.label}
                        </OpcionRadio>
                      ))}
                    </div>
                  </Grupo>
                ))}
              </div>
            </>
          )}

          {paso === 3 && (
            <>
              <Titulo>¿Dónde vas a trabajar?</Titulo>
              <Campo
                {...campo("servicio")}
                etiqueta="Servicio al que serás asignado"
                elegido={form.servicio}
                pie={(
                  <label className="mt-1 flex cursor-pointer items-start gap-2.5 py-2 text-sm text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={form.servicioNoListado}
                      onChange={(e) => poner({ servicioNoListado: e.target.checked, servicio: "" })}
                      className="mt-0.5 size-4 shrink-0 accent-blue-700"
                    />
                    <span>Marca esto solo si perteneces a Radiología u otro servicio que no está en la lista. Si tu servicio aparece, selecciónalo.</span>
                  </label>
                )}
              >
                <ListaConBusqueda
                  {...lista("servicio")}
                  opciones={opcionesServicio}
                  valor={form.servicio}
                  onChange={(servicio) => poner({ servicio })}
                  disabled={cargandoServicios || form.servicioNoListado}
                  placeholder={cargandoServicios ? "Cargando servicios…" : form.servicioNoListado ? "Sin servicio en el SIS" : "Escribe para buscar…"}
                />
              </Campo>
              {conEspecialidad ? (
                <Campo {...campo("especialidad")} etiqueta="Especialidad con la que trabajarás" opcional="si aplica" elegido={form.especialidad}>
                  <ListaConBusqueda
                    {...lista("especialidad")}
                    opciones={ESPECIALIDADES}
                    valor={form.especialidad}
                    onChange={(especialidad) => poner({ especialidad })}
                    placeholder="Escribe para buscar…"
                  />
                </Campo>
              ) : (
                <p className="text-sm text-slate-600 dark:text-slate-300">Como médico interno no llevas especialidad, solo el servicio asignado.</p>
              )}
              <Campo {...campo("autorizadoPor")} etiqueta="Jefatura que autoriza" nota={cargoJefatura}>
                <ListaConBusqueda
                  {...lista("autorizadoPor")}
                  opciones={JEFATURAS}
                  valor={form.autorizadoPor}
                  onChange={(autorizadoPor) => poner({ autorizadoPor })}
                  placeholder="Busca por nombre o cargo…"
                />
              </Campo>
            </>
          )}

          {paso === CONFIRMAR && (
            <>
              <div>
                <Titulo>Revisa antes de enviar</Titulo>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">Después de enviarla, acércate a ESDOMED para finalizar con la creación de tu usuario.</p>
              </div>
              <div className="divide-y divide-blue-200/70 overflow-hidden rounded-2xl border border-blue-200 bg-blue-50/60 dark:divide-blue-900/50 dark:border-blue-900/60 dark:bg-blue-950/20">
                <Parte titulo={PASOS[0]} onEditar={() => irA(1)}>
                  <Datos>
                    <div className="sm:col-span-2"><Dato etiqueta="Nombre completo">{form.nombre}</Dato></div>
                    <Dato etiqueta={documento}>{form.numeroDocumento}</Dato>
                    <Dato etiqueta="Teléfono">{form.telefono}</Dato>
                    <div className="sm:col-span-2"><Dato etiqueta="Correo electrónico">{form.correo}</Dato></div>
                  </Datos>
                </Parte>
                <Parte titulo={PASOS[1]} onEditar={() => irA(2)}>
                  <Datos>
                    <Dato etiqueta="Tipo de empleado">{etiquetaDe(CARGOS_USUARIO_SIS, form.cargo)}</Dato>
                    <Dato etiqueta="Junta o registro">{form.numeroJunta || "No aplica"}</Dato>
                    <Dato etiqueta="Médico residente">{etiquetaDe(RESPUESTAS_SI_NO, form.esResidente)}</Dato>
                    <Dato etiqueta="Ya ha tenido usuario en SIS">{etiquetaDe(RESPUESTAS_SI_NO, form.yaTuvoUsuario)}</Dato>
                  </Datos>
                </Parte>
                <Parte titulo={PASOS[2]} onEditar={() => irA(3)}>
                  <dl className="grid gap-y-3">
                    <Dato etiqueta="Servicio">{form.servicio || "No está en la lista"}</Dato>
                    <Dato etiqueta="Especialidad">{form.especialidad || "No aplica"}</Dato>
                    <Dato etiqueta="Jefatura que autoriza">
                      {form.autorizadoPor}
                      {cargoJefatura && <span className="block font-normal text-slate-600 dark:text-slate-300">{cargoJefatura}</span>}
                    </Dato>
                  </dl>
                </Parte>
              </div>
            </>
          )}
        </div>

        {error && <div className="mt-6"><Aviso tipo="error">{error}</Aviso></div>}

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-slate-200 pt-5 dark:border-slate-800">
          <button
            type="button"
            onClick={() => irA(paso - 1)}
            disabled={paso === 1 || enviando}
            className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 disabled:invisible dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft size={16} aria-hidden="true" />Anterior
          </button>
          {paso < CONFIRMAR ? (
            <button key="siguiente" type="submit" className={`${botonPrimario} min-h-11 px-5`}>
              Siguiente<ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : (
            <button key="enviar" type="submit" disabled={enviando} className={`${botonPrimario} min-h-11 px-5`}>
              {enviando ? <Loader2 size={16} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
              {enviando ? "Enviando…" : "Enviar solicitud"}
            </button>
          )}
        </div>
      </form>
    </>
  );
}

interface PropsCampo {
  id: string;
  error: string;
  etiqueta: string;
  children: ReactNode;
}

/** Un campo con su etiqueta, y debajo lo que falta o su nota. */
function Campo({ id, error, etiqueta, opcional, nota, elegido = "", pie, children }: PropsCampo & {
  opcional?: string;
  nota?: string;
  /** Lo elegido en una lista: en celular un nombre largo no cabe en la casilla y se repite completo. */
  elegido?: string;
  pie?: ReactNode;
}) {
  return (
    <div id={`${id}-campo`} className="min-w-0 scroll-my-6">
      <label htmlFor={id} className={preguntaCls}>
        {etiqueta}{opcional && <span className="font-normal text-slate-500 dark:text-slate-400"> ({opcional})</span>}
      </label>
      {children}
      <Nota id={id} error={error}>
        {nota ?? (elegido.length > 30 && <span className="sm:hidden">{elegido}</span>)}
      </Nota>
      {pie}
    </div>
  );
}

/** Pregunta de opciones de un toque. */
function Grupo({ id, error, etiqueta, children }: PropsCampo) {
  return (
    <div id={`${id}-campo`} role="radiogroup" aria-labelledby={`${id}-etiqueta`} aria-describedby={`${id}-nota`} className="min-w-0 scroll-my-6">
      <p id={`${id}-etiqueta`} className={preguntaCls}>{etiqueta}</p>
      {children}
      <Nota id={id} error={error} />
    </div>
  );
}

function Nota({ id, error, children }: { id: string; error: string; children?: ReactNode }) {
  return (
    <div id={`${id}-nota`} className="text-xs">
      {error
        ? <p role="alert" className="mt-1.5 font-semibold text-rose-700 dark:text-rose-300">{error}</p>
        : children && <p className="mt-1.5 text-slate-500 dark:text-slate-400">{children}</p>}
    </div>
  );
}

function Datos({ children }: { children: ReactNode }) {
  return <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>;
}
