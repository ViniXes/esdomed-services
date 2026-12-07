"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Ambulance,
  Briefcase,
  CalendarSearch,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  LayoutGrid,
  List,
  Stethoscope,
  Sun,
  UsersRound,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { doc, getDoc } from "@/lib/firestoreMeter";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import type { FilaPlanTrabajo, PlanTrabajo } from "@/types";
import { DateField } from "@/components/ui/DateField";
import { labelPeriodo } from "@/lib/esdomed/plan";
import { normalizarCodigoMarcacion } from "@/lib/esdomed/catalogo-plan";
import { cargarPersonalGestion, filasVisiblesPlan, vePermisosDeGestion } from "@/lib/esdomed/permisos-plan";
import {
  MIN_DIA,
  etiquetaSinTurno,
  fechaPlan,
  minutosDelDia,
  momentoTurno,
  sumarDias,
} from "@/lib/esdomed/turnos-dia";
import {
  ENCABEZADO_EXCEL,
  filasExcelDelDia,
  listaDelDia,
  personalDelDia,
  type PersonaDelDia,
} from "@/lib/esdomed/personalPorDia";

// Personal por día: se elige una fecha y se ve quién del plan de trabajo entra a
// turno, por grupo o en una sola lista, con su horario, permisos y ausencias.
// Lee el plan del mes (1 lectura) y lo recuerda mientras la página sigue abierta
// para moverse entre días sin releer.

const DIA_LARGO = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const ICONO_GRUPO: Record<string, LucideIcon> = {
  "Administrativo": Briefcase,
  "Consulta Externa": Stethoscope,
  "Equipo de emergencia": Ambulance,
  "Equipo de apoyo diurno / emergencia": Sun,
};

/** Nombre corto del grupo para la etiqueta de cada persona en la lista. */
const GRUPO_CORTO: Record<string, string> = {
  "Equipo de emergencia": "Emergencia",
  "Equipo de apoyo diurno / emergencia": "Apoyo diurno",
};

type Vista = "grupos" | "lista";

function isoDeFecha(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function fechaDeIso(valor: string | null): Date | null {
  const m = valor?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return isoDeFecha(d) === valor ? d : null;
}

function fechaLarga(d: Date): string {
  return `${DIA_LARGO[d.getDay()]} ${d.getDate()} de ${MES_LARGO[d.getMonth()]} de ${d.getFullYear()}`;
}

function inicialesNombre(nombre: string): string {
  const palabras = nombre.trim().split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return "?";
  if (palabras.length === 1) return palabras[0].slice(0, 2).toUpperCase();
  return (palabras[0][0] + palabras[palabras.length - 1][0]).toUpperCase();
}

function claveFila(f: FilaPlanTrabajo): string {
  return f.uid || f.codigoMarcacion || f.nombre;
}

/** Ausencias: ámbar = no viene; la incapacidad va en rose como en Mi horario. */
function claseAusencia(codigo: string): string {
  return codigo === "INC"
    ? "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-900"
    : "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-900";
}

/** Hora actual que avanza cada minuto ("en turno" cuando el día elegido es hoy). */
function useAhora(): Date {
  const [ahora, setAhora] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setAhora(new Date()), 60_000);
    return () => clearInterval(id);
  }, []);
  return ahora;
}

interface Leido {
  periodo: string;
  plan: PlanTrabajo | null;
  error: boolean;
}

export function PersonalPorDia() {
  const { profile } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const ahora = useAhora();

  // Fecha y vista van en la dirección (?fecha=YYYY-MM-DD&vista=lista): se puede
  // compartir y el botón de atrás vuelve a lo que se miró. Sin fecha, hoy.
  const hoyIso = isoDeFecha(ahora);
  const fechaParam = searchParams.get("fecha");
  const iso = fechaParam && fechaDeIso(fechaParam) ? fechaParam : hoyIso;
  const vista: Vista = searchParams.get("vista") === "lista" ? "lista" : "grupos";
  const fecha = useMemo(() => fechaDeIso(iso)!, [iso]);
  const hoy = useMemo(() => fechaDeIso(hoyIso)!, [hoyIso]);
  const esHoy = fecha.getTime() === hoy.getTime();
  const diferencia = Math.round((fecha.getTime() - hoy.getTime()) / 86_400_000);
  const relativo = diferencia === 0 ? "Hoy" : diferencia === 1 ? "Mañana" : diferencia === -1 ? "Ayer" : null;

  const viewerUid = profile?.uid ?? null;
  const viewerRole = profile?.role ?? null;
  const puedePlanificar = viewerRole === "asistente_esdomed" || viewerRole === "admin";

  const { periodo } = fechaPlan(fecha);

  // Planes tal como están en Firestore, por mes, mientras la página siga abierta.
  const cache = useRef(new Map<string, PlanTrabajo | null>());
  const [leido, setLeido] = useState<Leido | null>(null);
  const [grupoSel, setGrupoSel] = useState<string | null>(null);
  const [exportando, setExportando] = useState(false);

  useEffect(() => {
    if (!viewerRole) return;
    let vigente = true;
    // Los permisos de admin y asistente no se le muestran al personal operativo.
    const gestion = vePermisosDeGestion(viewerRole) ? Promise.resolve(null) : cargarPersonalGestion().catch(() => null);
    const lectura = cache.current.has(periodo)
      ? Promise.resolve({ plan: cache.current.get(periodo) ?? null, fallo: false })
      : getDoc(doc(db, "planes_trabajo", periodo))
          .then((snap) => {
            const plan = snap.exists() ? ({ id: snap.id, ...snap.data() } as PlanTrabajo) : null;
            cache.current.set(periodo, plan);
            return { plan, fallo: false };
          })
          .catch(() => ({ plan: null, fallo: true }));
    Promise.all([gestion, lectura]).then(([personalGestion, { plan, fallo }]) => {
      if (!vigente) return;
      setLeido({
        periodo,
        plan: plan && { ...plan, filas: filasVisiblesPlan(plan.filas, { uid: viewerUid, role: viewerRole }, personalGestion) },
        error: fallo,
      });
    });
    return () => {
      vigente = false;
    };
  }, [periodo, viewerUid, viewerRole]);

  const actual = leido?.periodo === periodo ? leido : null;
  const personal = useMemo(
    () => personalDelDia(actual ? { [actual.periodo]: actual.plan } : {}, fecha),
    [actual, fecha],
  );
  const lista = useMemo(() => listaDelDia(personal), [personal]);

  const grupoVista = grupoSel && personal.grupos.some((g) => g.grupo === grupoSel) ? grupoSel : null;
  const gruposVisibles = grupoVista === null ? personal.grupos : personal.grupos.filter((g) => g.grupo === grupoVista);
  const miGrupo = personal.grupos.find((g) => g.personas.some((p) => esLaPersona(p.fila, profile)))?.grupo ?? null;

  const ir = (cambios: { fecha?: Date; vista?: Vista }) => {
    const nuevaFecha = cambios.fecha ? isoDeFecha(cambios.fecha) : iso;
    const nuevaVista = cambios.vista ?? vista;
    const q = new URLSearchParams();
    if (nuevaFecha !== hoyIso) q.set("fecha", nuevaFecha);
    if (nuevaVista === "lista") q.set("vista", "lista");
    const texto = q.toString();
    router.replace(texto ? `${pathname}?${texto}` : pathname, { scroll: false });
  };

  // El Excel sale como se está viendo: en lista, o por grupo (con el filtro de grupo).
  const descargarExcel = async () => {
    setExportando(true);
    try {
      const XLSX = await import("xlsx");
      const personas = vista === "lista" ? lista : gruposVisibles.flatMap((g) => g.personas);
      const hoja = XLSX.utils.aoa_to_sheet([
        [`Personal ESDOMED · ${fechaLarga(fecha)}`],
        [],
        [...ENCABEZADO_EXCEL],
        ...filasExcelDelDia(personas),
      ]);
      hoja["!cols"] = [22, 34, 12, 26, 16, 8, 10, 10, 7, 50].map((wch) => ({ wch }));
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, hoja, "Personal");
      XLSX.writeFile(libro, `personal-esdomed-${iso}.xlsx`);
    } finally {
      setExportando(false);
    }
  };

  const ahoraMin = esHoy ? minutosDelDia(ahora) : null;
  const { totales } = personal;

  return (
    <div className="mx-auto max-w-6xl px-3 py-6 sm:px-4 sm:py-8">
      {/* Encabezado y fecha */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-cyan-300">
            <CalendarSearch size={13} aria-hidden="true" /> Personal por día
          </p>
          <h1 className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 font-heading text-xl font-bold text-slate-900 sm:text-2xl dark:text-white">
            <span className="first-letter:uppercase">{fechaLarga(fecha)}</span>
            {relativo && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
                {relativo}
              </span>
            )}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Plan de trabajo de {labelPeriodo(periodo).toLowerCase()}
            {personal.hayPlan && ` · ${totales.personas} ${totales.personas === 1 ? "persona" : "personas"}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            <BotonIcono etiqueta="Día anterior" onClick={() => ir({ fecha: sumarDias(fecha, -1) })}>
              <ChevronLeft size={17} aria-hidden="true" />
            </BotonIcono>
            <DateField
              value={iso}
              onChange={(v) => {
                const d = fechaDeIso(v);
                if (d) ir({ fecha: d });
              }}
              ariaLabel="Elegir el día"
              fromYear={2026}
              toYear={hoy.getFullYear() + 1}
              className="w-44"
            />
            <BotonIcono etiqueta="Día siguiente" onClick={() => ir({ fecha: sumarDias(fecha, 1) })}>
              <ChevronRight size={17} aria-hidden="true" />
            </BotonIcono>
          </div>
          {!esHoy && (
            <button
              type="button"
              onClick={() => ir({ fecha: hoy })}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
            >
              Hoy
            </button>
          )}
          <button
            type="button"
            onClick={descargarExcel}
            disabled={!actual || !personal.hayPlan || exportando}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:border-slate-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:border-slate-600"
          >
            <FileSpreadsheet size={15} aria-hidden="true" /> Excel
          </button>
        </div>
      </div>

      {!actual ? (
        <Esqueleto />
      ) : actual.error ? (
        <Aviso titulo="No se pudo cargar el plan de trabajo" detalle="Revisa la conexión y vuelve a elegir el día." />
      ) : !personal.hayPlan ? (
        <Aviso
          titulo={`El plan de ${labelPeriodo(periodo).toLowerCase()} aún no está creado`}
          detalle="Cuando se publique el plan del mes, aquí verás quién viene cada día."
        >
          {puedePlanificar && (
            <Link
              prefetch={false}
              href={`/esdomed-horarios/planes/${periodo}`}
              className="mt-4 inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white hover:bg-blue-700 dark:bg-cyan-500 dark:text-blue-950 dark:hover:bg-cyan-400"
            >
              Abrir el plan de {labelPeriodo(periodo).toLowerCase()} <ChevronRight size={15} aria-hidden="true" />
            </Link>
          )}
        </Aviso>
      ) : (
        <>
          {/* Totales: cada persona cuenta en uno solo */}
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <Total
              etiqueta="De turno"
              valor={totales.deTurno}
              detalle={totales.permisoPorHoras > 0 ? `${totales.permisoPorHoras} con permiso por horas` : "Entran este día"}
              destacado
            />
            <Total etiqueta="No vienen" valor={totales.ausentes} detalle="Permiso, vacaciones, incapacidad…" aviso={totales.ausentes > 0} />
            <Total etiqueta="Descansan" valor={totales.descansan} detalle="Libre o asueto" />
          </div>

          {/* Vista: por grupo o todos en una lista */}
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <div
              role="radiogroup"
              aria-label="Cómo ver al personal"
              className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-slate-700 dark:bg-slate-900"
            >
              <OpcionVista activa={vista === "grupos"} onClick={() => ir({ vista: "grupos" })} icono={LayoutGrid}>
                Por grupo
              </OpcionVista>
              <OpcionVista activa={vista === "lista"} onClick={() => ir({ vista: "lista" })} icono={List}>
                Lista
              </OpcionVista>
            </div>
            {vista === "lista" && (
              <p className="text-xs text-slate-500 dark:text-slate-400">Todos juntos, por hora de entrada.</p>
            )}
          </div>

          {vista === "grupos" && personal.grupos.length > 1 && (
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filtrar por grupo">
              <ChipGrupo activo={grupoVista === null} onClick={() => setGrupoSel(null)}>
                Todos los grupos
              </ChipGrupo>
              {personal.grupos.map((g) => (
                <ChipGrupo key={g.grupo} activo={grupoVista === g.grupo} onClick={() => setGrupoSel(g.grupo)}>
                  {g.grupo || "Sin grupo"}
                  <span className="tabular-nums opacity-70">{g.deTurno}</span>
                </ChipGrupo>
              ))}
            </div>
          )}

          {vista === "lista" ? (
            <div className="mt-4">
              <Tarjeta
                titulo="Todo el personal"
                icono={UsersRound}
                personas={lista}
                deTurno={totales.deTurno}
                ausentes={totales.ausentes}
                ahoraMin={ahoraMin}
                esLaPersona={(f) => esLaPersona(f, profile)}
                conGrupo
              />
            </div>
          ) : (
            <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              {gruposVisibles.map((g) => (
                <Tarjeta
                  key={g.grupo}
                  titulo={g.grupo || "Sin grupo"}
                  icono={ICONO_GRUPO[g.grupo] ?? UsersRound}
                  personas={g.personas}
                  deTurno={g.deTurno}
                  ausentes={g.ausentes}
                  esMiGrupo={g.grupo === miGrupo && !!miGrupo}
                  ahoraMin={ahoraMin}
                  esLaPersona={(f) => esLaPersona(f, profile)}
                />
              ))}
            </div>
          )}

          <p className="mt-5 text-[11px] text-slate-500 dark:text-slate-400">
            Sale del plan de trabajo del mes y cuenta solo a quien entra a turno ese día: quien sale en la mañana de un turno
            del día anterior no aparece aquí. Los permisos aparecen cuando ya están aprobados; una barra con el extremo recto
            sigue al día siguiente.
          </p>
        </>
      )}
    </div>
  );
}

function esLaPersona(fila: FilaPlanTrabajo, perfil: { uid?: string; codigoMarcacion?: string } | null | undefined): boolean {
  if (!perfil) return false;
  if (perfil.uid && fila.uid === perfil.uid) return true;
  const codigo = normalizarCodigoMarcacion(perfil.codigoMarcacion);
  return codigo !== "" && normalizarCodigoMarcacion(fila.codigoMarcacion) === codigo;
}

// ── Piezas ───────────────────────────────────────────────────────────────────

function BotonIcono({ etiqueta, onClick, children }: { etiqueta: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={etiqueta}
      title={etiqueta}
      className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 shadow-sm hover:border-slate-300 hover:text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600 dark:hover:text-white"
    >
      {children}
    </button>
  );
}

function OpcionVista({ activa, onClick, icono: Icono, children }: {
  activa: boolean;
  onClick: () => void;
  icono: LucideIcon;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={activa}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        activa
          ? "bg-blue-600 text-white dark:bg-cyan-400 dark:text-blue-950"
          : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
      }`}
    >
      <Icono size={15} aria-hidden="true" /> {children}
    </button>
  );
}

function Total({ etiqueta, valor, detalle, destacado = false, aviso = false }: {
  etiqueta: string;
  valor: number;
  detalle: string;
  destacado?: boolean;
  aviso?: boolean;
}) {
  const colorValor = aviso
    ? "text-amber-700 dark:text-amber-300"
    : destacado
      ? "text-blue-700 dark:text-cyan-300"
      : "text-slate-800 dark:text-slate-100";
  return (
    <div className="min-w-0 rounded-2xl border border-slate-200 bg-white px-3 py-3 shadow-sm sm:px-4 dark:border-slate-800 dark:bg-slate-900">
      <p className="truncate text-xs font-medium text-slate-500 dark:text-slate-400">{etiqueta}</p>
      <p className={`mt-0.5 font-heading text-2xl font-bold tabular-nums ${colorValor}`}>{valor}</p>
      <p className="truncate text-[11px] text-slate-500 dark:text-slate-400" title={detalle}>{detalle}</p>
    </div>
  );
}

function ChipGrupo({ activo, onClick, children }: { activo: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
        activo
          ? "border-blue-600 bg-blue-600 text-white dark:border-cyan-400 dark:bg-cyan-400 dark:text-blue-950"
          : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-slate-600"
      }`}
    >
      {children}
    </button>
  );
}

/** Tarjeta de un grupo, o de todo el personal en la vista de lista (`conGrupo`). */
function Tarjeta({ titulo, icono: Icono, personas, deTurno, ausentes, esMiGrupo = false, ahoraMin, esLaPersona, conGrupo = false }: {
  titulo: string;
  icono: LucideIcon;
  personas: PersonaDelDia[];
  deTurno: number;
  ausentes: number;
  esMiGrupo?: boolean;
  ahoraMin: number | null;
  esLaPersona: (f: FilaPlanTrabajo) => boolean;
  /** Cada persona lleva la etiqueta de su grupo (lista sin separar por grupo). */
  conGrupo?: boolean;
}) {
  const entran = personas.filter((p) => p.seccion === "turno");
  const noVienen = personas.filter((p) => p.seccion === "ausencia");
  const descansan = personas.filter((p) => p.seccion === "descanso" && p.estado.codigo !== "ASU");
  const asueto = personas.filter((p) => p.seccion === "descanso" && p.estado.codigo === "ASU");

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <header className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-3 sm:px-5 dark:border-slate-800">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 font-heading font-semibold text-slate-800 dark:text-slate-100">
            <Icono size={17} className="shrink-0 text-blue-600 dark:text-cyan-300" aria-hidden="true" />
            <span className="truncate">{titulo}</span>
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {deTurno} de turno
            {ausentes > 0 && (
              <span className="font-semibold text-amber-700 dark:text-amber-300"> · {ausentes} no {ausentes === 1 ? "viene" : "vienen"}</span>
            )}
          </p>
        </div>
        {esMiGrupo && (
          <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
            Tu grupo
          </span>
        )}
      </header>

      {entran.length === 0 ? (
        <p className="px-4 py-5 text-sm text-slate-500 sm:px-5 dark:text-slate-400">
          {conGrupo ? "Nadie entra a turno este día." : "Nadie de este grupo entra a turno este día."}
        </p>
      ) : (
        <div className="px-4 pb-1 pt-3 sm:px-5">
          <EscalaHoras />
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {entran.map((p) => (
              <FilaDeTurno key={claveFila(p.fila)} p={p} esYo={esLaPersona(p.fila)} ahoraMin={ahoraMin} conGrupo={conGrupo} />
            ))}
          </ul>
        </div>
      )}

      {noVienen.length > 0 && (
        <div className="border-t border-slate-100 px-4 py-3 sm:px-5 dark:border-slate-800">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">No vienen</p>
          <ul className="mt-1.5 space-y-2">
            {noVienen.map((p) => (
              <FilaAusente key={claveFila(p.fila)} p={p} esYo={esLaPersona(p.fila)} conGrupo={conGrupo} />
            ))}
          </ul>
        </div>
      )}

      {(descansan.length > 0 || asueto.length > 0) && (
        <div className="space-y-1 border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500 sm:px-5 dark:border-slate-800 dark:text-slate-400">
          {descansan.length > 0 && (
            <p>
              <span className="font-semibold text-slate-600 dark:text-slate-300">Descansan:</span>{" "}
              {descansan.map((p) => p.fila.nombre).join(", ")}
            </p>
          )}
          {asueto.length > 0 && (
            <p>
              <span className="font-semibold text-slate-600 dark:text-slate-300">Asueto:</span>{" "}
              {asueto.map((p) => p.fila.nombre).join(", ")}
            </p>
          )}
        </div>
      )}
    </section>
  );
}

function Avatar({ nombre, esYo, apagado = false }: { nombre: string; esYo: boolean; apagado?: boolean }) {
  return (
    <div
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
        esYo ? "bg-blue-600 text-white dark:bg-cyan-400 dark:text-blue-950" : "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-cyan-300"
      } ${apagado ? "opacity-60" : ""}`}
      aria-hidden="true"
    >
      {inicialesNombre(nombre)}
    </div>
  );
}

function Nombre({ fila, esYo, apagado = false }: { fila: FilaPlanTrabajo; esYo: boolean; apagado?: boolean }) {
  return (
    <p className={`flex items-center gap-1.5 text-sm font-semibold leading-tight ${apagado ? "text-slate-500 dark:text-slate-400" : "text-slate-800 dark:text-slate-100"}`}>
      <span className="truncate" title={[fila.nombre, fila.codigoMarcacion, fila.puesto].filter(Boolean).join(" · ")}>{fila.nombre}</span>
      {esYo && (
        <span className="shrink-0 rounded-full bg-blue-600 px-1.5 py-px text-[9px] font-bold text-white dark:bg-cyan-400 dark:text-blue-950">TÚ</span>
      )}
    </p>
  );
}

/** Etiqueta del grupo de la persona, en la vista de lista. */
function EtiquetaGrupo({ fila }: { fila: FilaPlanTrabajo }) {
  const grupo = fila.grupo?.trim() || "";
  return (
    <span
      title={grupo || "Sin grupo"}
      className="rounded bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300"
    >
      {GRUPO_CORTO[grupo] ?? (grupo || "Sin grupo")}
    </span>
  );
}

/** Persona que entra a turno ese día. */
function FilaDeTurno({ p, esYo, ahoraMin, conGrupo }: { p: PersonaDelDia; esYo: boolean; ahoraMin: number | null; conGrupo: boolean }) {
  const h = p.estado.horario;
  if (!h) return null;
  // Solo cuando el día elegido es hoy: dónde va el turno ahora.
  const momento = ahoraMin === null ? null : momentoTurno(p.estado, ahoraMin);
  const terminado = momento === "terminado";

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <Avatar nombre={p.fila.nombre} esYo={esYo} apagado={terminado} />
        <div className="min-w-0 flex-1">
          <Nombre fila={p.fila} esYo={esYo} apagado={terminado} />
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
            <span>{h.entrada} – {h.salida} · {h.horas} h</span>
            {conGrupo && <EtiquetaGrupo fila={p.fila} />}
            {p.estado.permisoParcial && (
              <span className="rounded bg-amber-50 px-1.5 text-[11px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                Permiso de {p.estado.permisoParcial.horas} h
              </span>
            )}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-blue-700 dark:bg-blue-950 dark:text-cyan-300">
            {p.estado.codigo}
          </span>
          {momento === "en_turno" && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" /> En turno
            </span>
          )}
          {momento === "por_entrar" && <span className="text-[11px] text-slate-500 dark:text-slate-400">Entra {h.entrada}</span>}
          {terminado && <span className="text-[11px] text-slate-400 dark:text-slate-500">Terminó</span>}
        </div>
      </div>
      <BarraDia p={p} ahoraMin={ahoraMin} />
    </li>
  );
}

function FilaAusente({ p, esYo, conGrupo }: { p: PersonaDelDia; esYo: boolean; conGrupo: boolean }) {
  const t = p.turnoCubierto;
  return (
    <li className="flex items-center gap-3">
      <Avatar nombre={p.fila.nombre} esYo={esYo} apagado />
      <div className="min-w-0 flex-1">
        <Nombre fila={p.fila} esYo={esYo} />
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">
          <span className="truncate">{t ? `Tenía ${t.codigo} · ${t.entrada} – ${t.salida}` : p.fila.puesto || p.fila.codigoMarcacion || ""}</span>
          {conGrupo && <EtiquetaGrupo fila={p.fila} />}
        </p>
      </div>
      <span className={`shrink-0 rounded-md px-2 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${claseAusencia(p.estado.codigo)}`}>
        {etiquetaSinTurno(p.estado)}
      </span>
    </li>
  );
}

/** Regla de 24 h alineada con las barras (avatar 36 px + separación 12 px). */
function EscalaHoras() {
  const marcas = [
    { pos: 0, label: "12 am" },
    { pos: 25, label: "6 am" },
    { pos: 50, label: "12 pm" },
    { pos: 75, label: "6 pm" },
    { pos: 100, label: "12 am" },
  ];
  return (
    <div className="relative ml-12 h-4 text-[10px] tabular-nums text-slate-400 dark:text-slate-500" aria-hidden="true">
      {marcas.map((m) => (
        <span
          key={m.pos}
          className={`absolute top-0 whitespace-nowrap ${m.pos === 0 ? "" : m.pos === 100 ? "-translate-x-full" : "-translate-x-1/2"}`}
          style={{ left: `${m.pos}%` }}
        >
          {m.label}
        </span>
      ))}
    </div>
  );
}

/** Las horas del día elegido que cubre el turno; extremo derecho recto si sigue al día siguiente. */
function BarraDia({ p, ahoraMin }: { p: PersonaDelDia; ahoraMin: number | null }) {
  const { inicio, fin } = p.estado;
  if (inicio == null || fin == null) return null;
  const sigue = fin > MIN_DIA;
  const izq = (Math.max(0, inicio) / MIN_DIA) * 100;
  const der = (Math.min(MIN_DIA, fin) / MIN_DIA) * 100;
  const color =
    ahoraMin === null
      ? "bg-blue-500 dark:bg-cyan-500"
      : ahoraMin >= Math.min(fin, MIN_DIA)
        ? "bg-slate-300 dark:bg-slate-600"
        : ahoraMin >= inicio
          ? "bg-blue-600 dark:bg-cyan-400"
          : "bg-blue-400/70 dark:bg-cyan-700";

  return (
    <div className="relative ml-12 mt-2 h-1.5 rounded-full bg-slate-100 dark:bg-slate-800" aria-hidden="true">
      <div
        className={`absolute inset-y-0 rounded-l-full ${color} ${sigue ? "" : "rounded-r-full"}`}
        style={{ left: `${izq}%`, width: `${Math.max(der - izq, 1)}%` }}
      />
      {ahoraMin !== null && (
        <div className="absolute -inset-y-1 w-px bg-slate-800/70 dark:bg-white/70" style={{ left: `${(ahoraMin / MIN_DIA) * 100}%` }} />
      )}
    </div>
  );
}

function Esqueleto() {
  return (
    <div aria-hidden="true">
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-[5.5rem] animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        ))}
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
            <div className="h-4 w-32 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
            <div className="mt-4 space-y-3">
              {Array.from({ length: 3 }, (_, j) => (
                <div key={j} className="flex items-center gap-3">
                  <div className="h-9 w-9 animate-pulse rounded-full bg-slate-100 dark:bg-slate-800" />
                  <div className="h-3 flex-1 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Aviso({ titulo, detalle, children }: { titulo: string; detalle: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900">
      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800">
        <CalendarSearch size={22} aria-hidden="true" />
      </div>
      <p className="mt-4 text-sm font-semibold text-slate-700 dark:text-slate-200">{titulo}</p>
      <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">{detalle}</p>
      {children}
    </div>
  );
}
