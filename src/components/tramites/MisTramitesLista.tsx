"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronRight, Paperclip, Pencil, Printer } from "lucide-react";
import type { TramitePersonal } from "@/types";
import { toDate } from "@/lib/pacientes/helpers";
import { labelPeriodo } from "@/lib/esdomed/plan";
import { fechaCorta } from "@/lib/inconsistenciasMarcacion/analisis";
import { rutaHojaInconsistencia } from "@/lib/inconsistenciasMarcacion/formato";
import { docsDeTramite, estadoVisibleTramite, faltaRecibidoRrhh, partesCategoria } from "@/lib/tramitesPersonal";
import { admiteControlLicencia, rutaControlLicencia } from "@/lib/tramites/controlLicencia";
import {
  agruparMisTramites, diaMes, diasDePermiso, FAMILIAS_TRAMITE, familiaDeTramite, mesesDeHistorial, primerosMeses,
  type FamiliaTramite,
} from "@/lib/tramites/misTramites";
import { botonSecundario, Segmentos, tarjeta } from "@/components/sis/ui";

// Los trámites de la persona, en el orden en que le sirven: lo que espera algo
// de ella, lo que está en revisión, sus próximos permisos y el historial por
// mes. Una fila solo muestra; el detalle y los cambios van en la ficha.

/** Trámites que se ven del historial antes de pedir los anteriores. */
const HISTORIAL_INICIAL = 10;
/** Si quedan tan pocos por mostrar, se muestran de una vez. */
const HISTORIAL_HOLGURA = 3;
/** Con menos, el filtro por tipo estorba más de lo que ayuda. */
const MIN_PARA_FILTRAR = 6;

const foco = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500";
const botonChico = `inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors ${foco}`;

interface Acciones {
  onAbrir: (t: TramitePersonal) => void;
  onAnexar: (t: TramitePersonal) => void;
  onEditar: (t: TramitePersonal) => void;
}

/** Segunda línea de la fila: cuándo es y cuánto dura. */
function datosDeFila(t: TramitePersonal, ahora: Date, conEnvio: boolean): string[] {
  const dias = diasDePermiso(t, ahora);
  const creado = toDate(t.creadoEn);
  const reclamo = t.reclamoMarcacion;
  return [
    dias,
    dias && t.horas ? `${t.horas} h` : "",
    reclamo ? `${labelPeriodo(reclamo.periodo)}: ${reclamo.dias.map((d) => fechaCorta(d.fecha).toLowerCase()).join(", ")}` : "",
    creado && (conEnvio || !dias) ? `enviado el ${diaMes(creado, ahora)}` : "",
  ].filter(Boolean);
}

const textoDocs = (n: number) => `${n} ${n === 1 ? "documento" : "documentos"}`;
const primeraMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function Fila({ t, uid, ahora, conEstado = false, conEnvio = false, onAbrir, children }: {
  t: TramitePersonal;
  uid: string;
  ahora: Date;
  /** Donde todo el grupo tiene el mismo estado, la pastilla sobra. */
  conEstado?: boolean;
  conEnvio?: boolean;
  onAbrir: (t: TramitePersonal) => void;
  /** Lo que se puede resolver sin abrir la ficha. */
  children?: ReactNode;
}) {
  const { codigo, nombre } = partesCategoria(t.categoria);
  const estado = estadoVisibleTramite(t);
  const docs = docsDeTramite(t).length;
  // El atajo al formato sale mientras no haya respaldo anexado, que es cuando
  // todavía hace falta; después se sigue imprimiendo desde la ficha.
  const conFormato = admiteControlLicencia(t) && docs === 0;
  const pastilla = conEstado && (
    <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${estado.pill}`}>
      {estado.label}
    </span>
  );
  return (
    <li className="relative px-4 py-3.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/50">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 font-heading text-sm font-bold text-blue-900 dark:bg-blue-950 dark:text-cyan-100" aria-hidden="true">
          {codigo}
        </span>
        <div className="min-w-0 flex-1">
          {/* El botón cubre toda la fila; los demás enlaces van por encima (z-10). */}
          <button
            type="button"
            onClick={() => onAbrir(t)}
            aria-haspopup="dialog"
            className="block w-full text-left text-[15px] font-semibold leading-snug text-slate-900 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-cyan-500 dark:text-white"
          >
            {nombre}
          </button>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-sm tabular-nums text-slate-600 dark:text-slate-300">
            <span>{primeraMayuscula(datosDeFila(t, ahora, conEnvio).join(" · "))}</span>
            {docs > 0 && (
              <span className="inline-flex items-center gap-1 whitespace-nowrap text-slate-500 dark:text-slate-400" title={textoDocs(docs)}>
                <Paperclip size={13} aria-hidden="true" />
                <span aria-hidden="true">{docs}</span>
                <span className="sr-only">{textoDocs(docs)}</span>
              </span>
            )}
          </p>
          {t.presentadoPor && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {t.empleadoId === uid ? `Lo presentó ${t.presentadoPor.nombre} a tu nombre` : `A nombre de ${t.empleadoNombre}`}
            </p>
          )}
          {/* En celular la pastilla baja al texto: a la derecha lo dejaba en una columna angosta. */}
          {pastilla && <span className="mt-1.5 flex sm:hidden">{pastilla}</span>}
        </div>
        {pastilla && <span className="hidden sm:flex">{pastilla}</span>}
        {conFormato && t.id && (
          <Link
            href={rutaControlLicencia([t.id])}
            prefetch={false}
            aria-label={`Imprimir el formato de licencia: ${nombre}`}
            title="Formato de licencia"
            className={`relative z-10 inline-flex h-10 min-w-10 shrink-0 items-center justify-center gap-1.5 rounded-xl px-2.5 text-sm font-semibold text-blue-700 transition-colors hover:bg-blue-100/70 dark:text-cyan-300 dark:hover:bg-blue-950 ${foco}`}
          >
            <Printer size={17} aria-hidden="true" />
            <span className="hidden md:inline">Formato</span>
          </Link>
        )}
        <ChevronRight size={16} className={`shrink-0 text-slate-400 ${conFormato ? "hidden sm:block" : ""}`} aria-hidden="true" />
      </div>
      {children && <div className="relative mt-3 sm:pl-[3.25rem]">{children}</div>}
    </li>
  );
}

/** Lo que falta resolver de un trámite que espera a la persona, a la vista. */
function PorHacer({ t, onAnexar, onEditar }: { t: TramitePersonal } & Pick<Acciones, "onAnexar" | "onEditar">) {
  const primario = `${botonChico} relative z-10 bg-blue-600 text-white hover:bg-blue-700`;
  if (faltaRecibidoRrhh(t) && t.reclamoMarcacion) {
    return (
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onAnexar(t)} className={primario}>
          <Paperclip size={15} aria-hidden="true" /> Anexar foto
        </button>
        <Link
          href={rutaHojaInconsistencia(t.reclamoMarcacion.periodo, t.reclamoMarcacion.dias.map((d) => d.fecha))}
          prefetch={false}
          className={`${botonSecundario} relative z-10 bg-white dark:bg-slate-900`}
        >
          <Printer size={15} aria-hidden="true" /> Ver hoja
        </Link>
      </div>
    );
  }
  return (
    <>
      {t.comentariosRevision && (
        <p className="mb-3 line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-slate-700 dark:text-slate-200">
          {t.comentariosRevision}
        </p>
      )}
      <button type="button" onClick={() => onEditar(t)} className={primario}>
        <Pencil size={15} aria-hidden="true" /> Corregir y reenviar
      </button>
    </>
  );
}

function Grupo({ titulo, n, pendiente = false, children }: { titulo: string; n: number; pendiente?: boolean; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2.5 flex items-center gap-2 font-heading text-base font-semibold text-slate-900 dark:text-white">
        {titulo}
        <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${
          pendiente
            ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
            : "bg-slate-200/70 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
        }`}>
          {n}
        </span>
      </h2>
      <ul className={`${tarjeta} divide-y divide-slate-100 overflow-hidden dark:divide-slate-800`}>{children}</ul>
    </section>
  );
}

function Historial({ tramites, uid, ahora, onAbrir }: { tramites: TramitePersonal[]; uid: string; ahora: Date } & Pick<Acciones, "onAbrir">) {
  const [familia, setFamilia] = useState<FamiliaTramite | "todos">("todos");
  const [completo, setCompleto] = useState(false);

  const familias = FAMILIAS_TRAMITE
    .map((f) => ({ ...f, n: tramites.filter((t) => familiaDeTramite(t) === f.id).length }))
    .filter((f) => f.n > 0);
  // Si el tipo elegido se queda sin trámites (cambió la lista), se ven todos.
  const elegida = familias.some((f) => f.id === familia) ? familia : "todos";
  const filtrados = elegida === "todos" ? tramites : tramites.filter((t) => familiaDeTramite(t) === elegida);
  const meses = mesesDeHistorial(filtrados);
  const primeros = primerosMeses(meses, HISTORIAL_INICIAL);
  const restantes = filtrados.length - primeros.reduce((a, m) => a + m.tramites.length, 0);
  const todo = completo || restantes <= HISTORIAL_HOLGURA;
  const visibles = todo ? meses : primeros;

  return (
    <section>
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 className="font-heading text-base font-semibold text-slate-900 dark:text-white">Historial</h2>
        {familias.length > 1 && tramites.length >= MIN_PARA_FILTRAR && (
          <Segmentos
            valor={elegida}
            onChange={setFamilia}
            etiqueta="Tipo de trámite"
            opciones={[{ id: "todos", label: "Todos", n: tramites.length }, ...familias]}
          />
        )}
      </div>
      <div className={`${tarjeta} overflow-hidden`}>
        {visibles.map((m) => (
          <div key={m.periodo} className="border-t border-slate-100 first:border-t-0 dark:border-slate-800">
            <h3 className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-950/40 dark:text-slate-300">
              {m.periodo ? labelPeriodo(m.periodo) : "Sin fecha"}
            </h3>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {m.tramites.map((t) => <Fila key={t.id} t={t} uid={uid} ahora={ahora} conEstado onAbrir={onAbrir} />)}
            </ul>
          </div>
        ))}
      </div>
      {!todo && (
        <div className="mt-3 flex justify-center">
          <button type="button" onClick={() => setCompleto(true)} className={botonSecundario}>
            Ver anteriores ({restantes})
          </button>
        </div>
      )}
    </section>
  );
}

export function MisTramitesLista({ tramites, uid, onAbrir, onAnexar, onEditar }: { tramites: TramitePersonal[]; uid: string } & Acciones) {
  const [ahora] = useState(() => new Date());
  const { accion, revision, proximos, historial } = agruparMisTramites(tramites, ahora);
  const comun = { uid, ahora, onAbrir };
  return (
    <div className="space-y-7">
      {accion.length > 0 && (
        <Grupo titulo="Necesita algo de ti" n={accion.length} pendiente>
          {accion.map((t) => (
            <Fila key={t.id} t={t} {...comun} conEstado>
              <PorHacer t={t} onAnexar={onAnexar} onEditar={onEditar} />
            </Fila>
          ))}
        </Grupo>
      )}
      {revision.length > 0 && (
        <Grupo titulo="En revisión" n={revision.length}>
          {revision.map((t) => <Fila key={t.id} t={t} {...comun} conEnvio />)}
        </Grupo>
      )}
      {proximos.length > 0 && (
        <Grupo titulo="Próximos permisos aprobados" n={proximos.length}>
          {proximos.map((t) => <Fila key={t.id} t={t} {...comun} />)}
        </Grupo>
      )}
      {historial.length > 0 && <Historial tramites={historial} uid={uid} ahora={ahora} onAbrir={onAbrir} />}
    </div>
  );
}
