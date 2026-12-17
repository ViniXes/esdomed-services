"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Merge, SearchX } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useAvisoTemporal, useDatosSis, useSis } from "@/components/sis/api";
import { DialogoMotivo } from "@/components/sis/DialogoMotivo";
import { BotonActualizar, BotonExcel, Buscador, FiltroPeriodo } from "@/components/sis/filtros";
import {
  Aviso, FilasCargando, Hero, Pastilla, Vacio, botonHero, botonPrimario, botonSecundario, botonTextoAnula, tarjeta,
} from "@/components/sis/ui";
import { gestionaUnificaciones, rutaUnificaciones, veUnificaciones } from "@/lib/accesoUnificaciones";
import { fechaHoraRegistro, hoyElSalvador } from "@/lib/sisFormato";
import { fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import {
  FECHA_MINIMA_UNIFICACION, coincideUnificacion, contarUnificaciones, filasExcelUnificaciones, rangoDelPeriodo,
  type PeriodoUnificaciones, type RangoFechas, type Unificacion,
} from "@/lib/unificacionesExpediente";

// Listado de expedientes unificados: de aquí sale el informe si lo piden. El
// período va por la fecha de la unificación. Una reportada por error se anula:
// sigue en el listado, marcada, con quién y por qué. DIMES lo ve igual, sin
// reportar ni anular.

const RUTA_API = "/api/unificaciones-expediente";
const SIN_UNIFICACIONES: Unificacion[] = [];

const th = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400";

export function ListaUnificaciones() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const { llamar } = useSis();
  const puedeEntrar = veUnificaciones(profile?.role);
  const gestiona = gestionaUnificaciones(profile?.role);
  const rutaReportar = `${rutaUnificaciones(profile?.role)}/reportar`;

  const hoy = hoyElSalvador();
  const [periodo, setPeriodo] = useState<PeriodoUnificaciones>("30d");
  const [elegido, setElegido] = useState<RangoFechas>({ desde: `${hoy.slice(0, 7)}-01`, hasta: hoy });
  const rango = rangoDelPeriodo(periodo, hoy, elegido);
  const { datos, cargando, error, recargar } = useDatosSis<RangoFechas & { unificaciones: Unificacion[] }>(
    `${RUTA_API}?desde=${rango.desde}&hasta=${rango.hasta}`, "No se pudo cargar el listado.", puedeEntrar,
  );
  const [texto, setTexto] = useState("");
  const [porAnular, setPorAnular] = useState<Unificacion | null>(null);
  const [aviso, avisar] = useAvisoTemporal();
  const [errorExcel, setErrorExcel] = useState("");

  useEffect(() => {
    if (!loading && !puedeEntrar) router.replace("/");
  }, [loading, puedeEntrar, router]);

  // Al cambiar de período, lo que quedó del anterior no se muestra como si fuera de este.
  const alDia = datos !== null && datos.desde === rango.desde && datos.hasta === rango.hasta;
  const lista = alDia ? datos.unificaciones : SIN_UNIFICACIONES;
  const conteo = useMemo(() => contarUnificaciones(lista), [lista]);
  const visibles = useMemo(() => lista.filter((u) => coincideUnificacion(u, texto)), [lista, texto]);
  const buscando = texto.trim() !== "";

  if (loading || !puedeEntrar) return null;

  const anular = async (u: Unificacion, motivo: string) => {
    await llamar(`${RUTA_API}/${encodeURIComponent(u.id)}`, "PATCH", { anular: true, motivo });
    setPorAnular(null);
    avisar(`Unificación anulada: ${u.paciente}. Sigue en el listado, marcada como anulada.`);
    recargar();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <Hero icono={Merge} titulo="Unificación de expedientes" dato={alDia ? textoConteo(conteo) : undefined}>
        {gestiona && (
          <Link prefetch={false} href={rutaReportar} className={botonHero}>
            <Merge size={16} aria-hidden="true" />Reportar unificación
          </Link>
        )}
      </Hero>

      <div className="space-y-3">
        <FiltroPeriodo periodo={periodo} onPeriodo={setPeriodo} elegido={elegido} onElegir={setElegido} minimo={FECHA_MINIMA_UNIFICACION} hoy={hoy} />
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Buscador valor={texto} onChange={setTexto} etiqueta="Buscar por expediente, paciente o quien reportó" />
          <div className="flex gap-2">
            {/* Exporta lo que se está viendo (respeta el período y la búsqueda). */}
            <BotonExcel
              vacio={visibles.length === 0}
              onError={setErrorExcel}
              className="flex-1 sm:flex-none"
              preparar={() => ({
                filas: filasExcelUnificaciones(visibles),
                anchos: [34, 14, 14, 13, 34, 30, 17, 28, 10, 30, 17, 34],
                hoja: "Unificaciones",
                archivo: `unificacion_expedientes_${rango.desde ? `${rango.desde}_a_${rango.hasta}` : `completo_${hoy}`}`,
              })}
            />
            <BotonActualizar cargando={cargando} onClick={recargar} className="flex-1 sm:flex-none" />
          </div>
        </div>
      </div>

      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {(error || errorExcel) && <Aviso tipo="error">{error || errorExcel}</Aviso>}

      {!alDia ? (
        !error && <FilasCargando etiqueta="Cargando unificaciones" />
      ) : visibles.length > 0 ? (
        <>
          <div className={`${tarjeta} @container overflow-hidden`}>
            <table className="hidden w-full table-fixed text-sm @5xl:table">
              <colgroup>
                <col />
                <col className="w-[8rem]" />
                <col className="w-[8rem]" />
                <col className="w-[8rem]" />
                <col className="w-[13rem]" />
                {gestiona && <col className="w-[6rem]" />}
              </colgroup>
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40">
                <tr>
                  <th scope="col" className={th}>Paciente</th>
                  <th scope="col" className={th}>Queda</th>
                  <th scope="col" className={th}>Descartado</th>
                  <th scope="col" className={th}>Unificado el</th>
                  <th scope="col" className={th}>Reportado por</th>
                  {gestiona && <th scope="col" className={th}><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              {/* Un <tbody> por unificación: la anulada lleva debajo, a todo el ancho, quién la anuló y por qué. */}
              {visibles.map((u) => {
                const esAnulada = u.estado === "anulada";
                const tono = esAnulada ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200";
                const td = `px-4 align-top ${esAnulada ? "pb-1 pt-3" : "py-3"}`;
                return (
                  <tbody key={u.id} className="border-t border-slate-100 dark:border-slate-800">
                    <tr>
                      <th scope="row" className={`${td} text-left font-normal`}><Paciente unificacion={u} /></th>
                      <td className={`${td} whitespace-nowrap tabular-nums ${esAnulada ? tono : "font-semibold text-slate-900 dark:text-slate-100"}`}>{u.expedienteQueda}</td>
                      <td className={`${td} whitespace-nowrap tabular-nums ${tono}`}>{u.expedienteDescartado}</td>
                      <td className={`${td} whitespace-nowrap tabular-nums ${tono}`}>{fechaBajaTexto(u.fechaUnificacion)}</td>
                      <td className={`${td} ${tono}`}>
                        <span className="block break-words">{u.reportadoPorNombre || "—"}</span>
                        <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">{fechaHoraRegistro(u.reportadoEn)}</span>
                      </td>
                      {/* El botón trae su propio relleno: la celda cede el suyo para que quepa en la columna. */}
                      {gestiona && (
                        <td className="whitespace-nowrap py-2.5 pl-0 pr-2 text-right align-top">
                          {u.puedeAnular && (
                            <button type="button" onClick={() => setPorAnular(u)} className={botonTextoAnula}>
                              <Ban size={13} aria-hidden="true" />Anular
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                    {esAnulada && (
                      <tr>
                        <td colSpan={gestiona ? 6 : 5} className="px-4 pb-3"><Anulacion unificacion={u} /></td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>

            {/* Donde las columnas no caben (celular, o el panel angosto) el mismo listado va apilado. */}
            <ul className="divide-y divide-slate-100 @5xl:hidden dark:divide-slate-800">
              {visibles.map((u) => {
                const esAnulada = u.estado === "anulada";
                const tono = esAnulada ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200";
                return (
                  <li key={u.id} className="px-4 py-3.5">
                    <Paciente unificacion={u} />
                    <dl className="mt-2 grid max-w-md grid-cols-3 gap-x-3">
                      {([["Queda", u.expedienteQueda], ["Descartado", u.expedienteDescartado], ["Unificado el", fechaBajaTexto(u.fechaUnificacion)]] as const).map(([etiqueta, valor], i) => (
                        <div key={etiqueta}>
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{etiqueta}</dt>
                          <dd className={`text-sm tabular-nums ${i === 0 && !esAnulada ? "font-semibold text-slate-900 dark:text-slate-100" : tono}`}>{valor}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      Reportó {u.reportadoPorNombre || "—"} · {fechaHoraRegistro(u.reportadoEn)}
                    </p>
                    {esAnulada && <Anulacion unificacion={u} />}
                    {u.puedeAnular && (
                      <button type="button" onClick={() => setPorAnular(u)} className={`${botonTextoAnula} -ml-2 mt-1.5`}>
                        <Ban size={13} aria-hidden="true" />Anular
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400" role="status">
            {buscando ? `${visibles.length} de ${lista.length}` : `${lista.length} ${lista.length === 1 ? "registro" : "registros"}`}
          </p>
        </>
      ) : buscando ? (
        <Vacio icono={SearchX} titulo={periodo === "todas" ? "Sin resultados" : "Sin resultados en estas fechas"}>
          {periodo === "todas"
            ? <button type="button" onClick={() => setTexto("")} className={botonSecundario}>Borrar la búsqueda</button>
            : <button type="button" onClick={() => setPeriodo("todas")} className={botonSecundario}>Buscar en todas las fechas</button>}
        </Vacio>
      ) : (
        <Vacio icono={Merge} titulo={periodo === "todas" ? "Aún no se ha reportado ninguna unificación" : "Ninguna unificación en estas fechas"}>
          {gestiona && (
            <Link prefetch={false} href={rutaReportar} className={botonPrimario}>
              <Merge size={16} aria-hidden="true" />Reportar unificación
            </Link>
          )}
        </Vacio>
      )}

      {porAnular && (
        <DialogoMotivo
          titulo="Anular unificación"
          icono={Ban}
          boton="Anular unificación"
          etiqueta="Motivo de la anulación"
          onConfirmar={(motivo) => anular(porAnular, motivo)}
          onCerrar={() => setPorAnular(null)}
        >
          <span className="font-semibold text-slate-900 dark:text-slate-100">{porAnular.paciente || "Sin nombre"}</span>
          {" · "}queda {porAnular.expedienteQueda}, descartado {porAnular.expedienteDescartado}
        </DialogoMotivo>
      )}
    </div>
  );
}

function textoConteo({ vigentes, anuladas }: { vigentes: number; anuladas: number }): string {
  const base = vigentes === 1 ? "1 expediente unificado" : `${vigentes} expedientes unificados`;
  if (anuladas === 0) return base;
  return `${base} · ${anuladas === 1 ? "1 anulada" : `${anuladas} anuladas`}`;
}

/** El paciente y la observación; el de una anulada va tachado y con su marca. */
function Paciente({ unificacion: u }: { unificacion: Unificacion }) {
  const esAnulada = u.estado === "anulada";
  return (
    <>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={esAnulada
          ? "break-words font-semibold text-slate-500 line-through decoration-slate-400 dark:text-slate-400"
          : "break-words font-semibold text-slate-900 dark:text-slate-100"}
        >
          {u.paciente || "Sin nombre"}
        </span>
        {esAnulada && <Pastilla tono="neutro">Anulada</Pastilla>}
      </div>
      {u.observacion && <p className="mt-0.5 break-words text-xs text-slate-600 dark:text-slate-300">{u.observacion}</p>}
      {u.origen === "fecha_generica" && <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">Marcada en Fecha genérica</p>}
    </>
  );
}

function Anulacion({ unificacion: u }: { unificacion: Unificacion }) {
  return (
    <p className="mt-1 max-w-3xl text-xs text-slate-500 dark:text-slate-400">
      Anulada por {u.anuladaPorNombre || "—"}
      {u.anuladaEn && ` · ${fechaHoraRegistro(u.anuladaEn)}`}
      {u.motivoAnulacion && <> · <span className="text-slate-700 dark:text-slate-200">{u.motivoAnulacion}</span></>}
    </p>
  );
}
