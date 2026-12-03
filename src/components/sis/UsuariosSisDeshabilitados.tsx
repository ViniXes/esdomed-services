"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Download, Eye, Loader2, RefreshCw, Search, SearchX, UserMinus, UserX, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { RUTA_REPORTAR_BAJA_SIS, consultaSis, gestionaSis } from "@/lib/accesoSis";
import { fechaHoraRegistro, hoyElSalvador } from "@/lib/sisFormato";
import {
  MAX_BAJAS_SIS, MOTIVO_ANULACION_MAX, contarBajas, etiquetaTipoUsuario, fechaBajaTexto, filasExcelBajas, filtrarBajas,
  tiposPresentes, validarMotivoAnulacion, type BajaSis,
} from "@/lib/usuariosSisDeshabilitados";
import { mensajeError, useAvisoTemporal, useDatosSis, useSis } from "./api";
import {
  Aviso, Dialogo, FilasCargando, Hero, MarcaHero, Pastilla, Vacio, botonHero, botonPeligro, botonPrimario, botonSecundario,
  botonTextoAnula, etiquetaCls, inputCls, tarjeta,
} from "./ui";

// Usuarios del SIS deshabilitados: la tabla que consulta DIMES. Quien gestiona
// el SIS (admin y asistente ESDOMED) reporta las bajas y puede anular una
// reportada por error; anulada sigue en la tabla, marcada, con quién y por qué.

const RUTA = "/api/usuarios-sis-deshabilitados";
const SIN_BAJAS: BajaSis[] = [];

const th = "px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400";

export function UsuariosSisDeshabilitados() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const rol = profile?.role;
  const puedeEntrar = consultaSis(rol);
  const gestiona = gestionaSis(rol);

  const { datos, sinDatos, cargando, error, recargar } = useDatosSis<{ bajas: BajaSis[]; hayMas: boolean }>(
    RUTA, "No se pudieron cargar los usuarios deshabilitados.", puedeEntrar,
  );
  const [texto, setTexto] = useState("");
  const [tipoElegido, setTipoElegido] = useState("");
  const [porAnular, setPorAnular] = useState<BajaSis | null>(null);
  const [aviso, avisar] = useAvisoTemporal();
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState("");

  useEffect(() => {
    if (!loading && !puedeEntrar) router.replace("/dashboard");
  }, [loading, puedeEntrar, router]);

  const bajas = datos?.bajas ?? SIN_BAJAS;
  const conteo = useMemo(() => contarBajas(bajas), [bajas]);
  const tipos = useMemo(() => tiposPresentes(bajas), [bajas]);
  // Un tipo que ya no está en la lista (tras actualizar) deja de filtrar.
  const tipo = tipos.some((t) => t.value === tipoElegido) ? tipoElegido : "";
  const visibles = useMemo(() => filtrarBajas(bajas, { texto, tipo }), [bajas, texto, tipo]);
  const filtrando = texto.trim() !== "" || tipo !== "";

  if (loading || !puedeEntrar) return null;

  // Exporta lo que se está viendo (respeta la búsqueda y el tipo).
  const exportar = async () => {
    if (visibles.length === 0) return;
    setExportando(true);
    setErrorExcel("");
    try {
      const XLSX = await import("xlsx");
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasExcelBajas(visibles)), "Usuarios deshabilitados");
      XLSX.writeFile(libro, `usuarios_sis_deshabilitados_${hoyElSalvador()}.xlsx`);
    } catch {
      setErrorExcel("No se pudo generar el archivo de Excel.");
    } finally {
      setExportando(false);
    }
  };

  const anulada = (baja: BajaSis) => {
    setPorAnular(null);
    avisar(`Baja anulada: ${baja.nombre}. Sigue en la tabla, marcada como anulada.`);
    recargar();
  };

  const quitarFiltros = () => {
    setTexto("");
    setTipoElegido("");
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <Hero icono={UserX} titulo="Usuarios SIS deshabilitados" dato={datos ? textoConteo(conteo) : undefined}>
        {gestiona ? (
          <Link prefetch={false} href={RUTA_REPORTAR_BAJA_SIS} className={botonHero}>
            <UserMinus size={16} aria-hidden="true" />Reportar baja
          </Link>
        ) : (
          <MarcaHero icono={Eye}>Solo consulta</MarcaHero>
        )}
      </Hero>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <input
            type="search"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Buscar por empleado o por quien reportó"
            aria-label="Buscar por empleado o por quien reportó"
            autoComplete="off"
            className={`${inputCls} pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden`}
          />
          {texto && (
            <button
              type="button"
              onClick={() => setTexto("")}
              aria-label="Borrar la búsqueda"
              className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-2 focus-visible:outline-cyan-500 dark:hover:bg-slate-700 dark:hover:text-slate-200"
            >
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </div>
        <select
          value={tipo}
          onChange={(e) => setTipoElegido(e.target.value)}
          aria-label="Tipo de usuario"
          disabled={tipos.length === 0}
          className={`${inputCls} sm:w-60`}
        >
          <option value="">Todos los tipos de usuario</option>
          {tipos.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
        <div className="flex gap-2">
          <button type="button" onClick={() => void exportar()} disabled={exportando || visibles.length === 0} className={`${botonSecundario} flex-1 sm:flex-none`}>
            {exportando ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
            Excel
          </button>
          <button type="button" onClick={recargar} disabled={cargando} className={`${botonSecundario} flex-1 sm:flex-none`}>
            <RefreshCw size={14} className={cargando ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
            Actualizar
          </button>
        </div>
      </div>

      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {(error || errorExcel) && <Aviso tipo="error">{error || errorExcel}</Aviso>}

      {sinDatos ? (
        <FilasCargando etiqueta="Cargando usuarios deshabilitados" />
      ) : visibles.length > 0 ? (
        <>
          <div className={`${tarjeta} @container overflow-hidden`}>
            {/* Columnas de ancho fijo: lo que trae una fila (un nombre largo, la nota de una anulada) no mueve a las demás. */}
            <table className="hidden w-full table-fixed text-sm @5xl:table">
              <colgroup>
                <col />
                <col className="w-[10.5rem]" />
                <col className="w-[8rem]" />
                <col className="w-[8rem]" />
                <col className="w-[12.5rem]" />
                {gestiona && <col className="w-[6rem]" />}
              </colgroup>
              <thead className="border-b border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40">
                <tr>
                  <th scope="col" className={th}>Empleado</th>
                  <th scope="col" className={th}>Tipo de usuario</th>
                  <th scope="col" className={th}><abbr title="Fecha de baja según Recursos Humanos" className="no-underline">Baja RRHH</abbr></th>
                  <th scope="col" className={th}><abbr title="Fecha de baja del SIS" className="no-underline">Baja SIS</abbr></th>
                  <th scope="col" className={th}>Reportado por</th>
                  {gestiona && <th scope="col" className={th}><span className="sr-only">Acciones</span></th>}
                </tr>
              </thead>
              {/* Un <tbody> por baja: la anulada lleva debajo, a todo el ancho, quién la anuló y por qué. */}
              {visibles.map((b) => {
                const esAnulada = b.estado === "anulada";
                const apagado = esAnulada ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200";
                const td = `px-4 align-top ${esAnulada ? "pb-1 pt-3" : "py-3"}`;
                return (
                  <tbody key={b.id} className="border-t border-slate-100 dark:border-slate-800">
                    <tr>
                      <th scope="row" className={`${td} text-left font-normal`}><Empleado baja={b} /></th>
                      <td className={`${td} ${apagado}`}>{etiquetaTipoUsuario(b.tipoUsuario, b.tipoUsuarioEtiqueta)}</td>
                      <td className={`${td} whitespace-nowrap tabular-nums ${apagado}`}>{fechaBajaTexto(b.fechaBajaRrhh)}</td>
                      <td className={`${td} whitespace-nowrap tabular-nums ${apagado}`}>{fechaBajaTexto(b.fechaBaja)}</td>
                      <td className={`${td} ${apagado}`}>
                        <span className="block break-words">{b.reportadoPorNombre || "—"}</span>
                        <span className="block text-xs tabular-nums text-slate-500 dark:text-slate-400">{fechaHoraRegistro(b.reportadoEn)}</span>
                      </td>
                      {gestiona && (
                        // El botón trae su propio relleno: la celda cede el suyo para que quepa en la columna.
                        <td className="whitespace-nowrap py-2.5 pl-0 pr-2 text-right align-top">
                          {!esAnulada && (
                            <button type="button" onClick={() => setPorAnular(b)} className={botonTextoAnula}>
                              <Ban size={13} aria-hidden="true" />Anular
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                    {esAnulada && (
                      <tr>
                        <td colSpan={gestiona ? 6 : 5} className="px-4 pb-3"><Anulacion baja={b} /></td>
                      </tr>
                    )}
                  </tbody>
                );
              })}
            </table>

            {/* Donde las columnas no caben (celular, o el panel angosto) la misma tabla va apilada. Decide el ancho de la tarjeta, no el de la ventana. */}
            <ul className="divide-y divide-slate-100 @5xl:hidden dark:divide-slate-800">
              {visibles.map((b) => {
                const esAnulada = b.estado === "anulada";
                const apagado = esAnulada ? "text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-200";
                return (
                  <li key={b.id} className="px-4 py-3.5">
                    <Empleado baja={b} />
                    <p className={`mt-1 text-sm ${apagado}`}>{etiquetaTipoUsuario(b.tipoUsuario, b.tipoUsuarioEtiqueta)}</p>
                    <dl className="mt-2 flex gap-x-4">
                      {([["Baja RRHH", b.fechaBajaRrhh], ["Baja SIS", b.fechaBaja]] as const).map(([etiqueta, fecha]) => (
                        // Ancho fijo: la segunda fecha cae en el mismo sitio en todas las filas.
                        <div key={etiqueta} className="w-28">
                          <dt className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{etiqueta}</dt>
                          <dd className={`text-sm tabular-nums ${apagado}`}>{fechaBajaTexto(fecha)}</dd>
                        </div>
                      ))}
                    </dl>
                    <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                      Reportó {b.reportadoPorNombre || "—"} · {fechaHoraRegistro(b.reportadoEn)}
                    </p>
                    {esAnulada && <Anulacion baja={b} />}
                    {gestiona && !esAnulada && (
                      <button type="button" onClick={() => setPorAnular(b)} className={`${botonTextoAnula} -ml-2 mt-1.5`}>
                        <Ban size={13} aria-hidden="true" />Anular
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400" role="status">
            {filtrando ? `${visibles.length} de ${bajas.length}` : `${bajas.length} ${bajas.length === 1 ? "registro" : "registros"}`}
            {datos?.hayMas && ` · Se muestran las ${MAX_BAJAS_SIS} bajas más recientes.`}
          </p>
        </>
      ) : !error && (
        filtrando ? (
          <Vacio icono={SearchX} titulo="Sin resultados">
            <button type="button" onClick={quitarFiltros} className={botonSecundario}>Quitar filtros</button>
          </Vacio>
        ) : (
          <Vacio icono={UserX} titulo="Aún no se ha reportado ninguna baja">
            {gestiona && (
              <Link prefetch={false} href={RUTA_REPORTAR_BAJA_SIS} className={botonPrimario}>
                <UserMinus size={16} aria-hidden="true" />Reportar baja
              </Link>
            )}
          </Vacio>
        )
      )}

      {porAnular && <AnularBaja baja={porAnular} onCerrar={() => setPorAnular(null)} onAnulada={() => anulada(porAnular)} />}
    </div>
  );
}

function textoConteo({ vigentes, anuladas }: { vigentes: number; anuladas: number }): string {
  const base = vigentes === 1 ? "1 usuario deshabilitado" : `${vigentes} usuarios deshabilitados`;
  if (anuladas === 0) return base;
  return `${base} · ${anuladas === 1 ? "1 baja anulada" : `${anuladas} bajas anuladas`}`;
}

/** El nombre; el de una baja anulada va tachado y con su marca, para que nadie lo lea como vigente. */
function Empleado({ baja }: { baja: BajaSis }) {
  const esAnulada = baja.estado === "anulada";
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className={esAnulada
        ? "font-semibold text-slate-500 line-through decoration-slate-400 dark:text-slate-400"
        : "font-semibold text-slate-900 dark:text-slate-100"}
      >
        {baja.nombre}
      </span>
      {esAnulada && <Pastilla tono="neutro">Anulada</Pastilla>}
    </div>
  );
}

function Anulacion({ baja }: { baja: BajaSis }) {
  return (
    <p className="mt-1 max-w-3xl text-xs text-slate-500 dark:text-slate-400">
      Anulada por {baja.anuladaPorNombre || "—"}
      {baja.anuladaEn && ` · ${fechaHoraRegistro(baja.anuladaEn)}`}
      {baja.motivoAnulacion && <> · <span className="text-slate-700 dark:text-slate-200">{baja.motivoAnulacion}</span></>}
    </p>
  );
}

/** Anular una baja reportada por error: pide el motivo, que queda a la vista en la tabla. */
function AnularBaja({ baja, onCerrar, onAnulada }: { baja: BajaSis; onCerrar: () => void; onAnulada: () => void }) {
  const { llamar } = useSis();
  const [motivo, setMotivo] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const idMotivo = useId();

  const anular = async () => {
    const valido = validarMotivoAnulacion(motivo);
    if (!valido.ok) {
      setError(valido.error);
      return;
    }
    setOcupado(true);
    setError("");
    try {
      await llamar(`${RUTA}/${encodeURIComponent(baja.id)}`, "PATCH", { anular: true, motivo: valido.motivo });
      onAnulada();
    } catch (e) {
      setError(mensajeError(e, "No se pudo anular la baja. Intenta de nuevo."));
      setOcupado(false);
    }
  };

  return (
    <Dialogo etiqueta="Anular baja de SIS" onCerrar={ocupado ? undefined : onCerrar} alineado="izquierda">
      <h2 className="font-heading text-lg font-bold text-slate-900 dark:text-slate-100">Anular baja</h2>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        <span className="font-semibold text-slate-900 dark:text-slate-100">{baja.nombre}</span>
        {" · "}{etiquetaTipoUsuario(baja.tipoUsuario, baja.tipoUsuarioEtiqueta)} · baja del SIS {fechaBajaTexto(baja.fechaBaja)}
      </p>

      <label htmlFor={idMotivo} className={`${etiquetaCls} mt-5`}>Motivo de la anulación</label>
      <textarea
        id={idMotivo}
        data-foco-inicial
        value={motivo}
        onChange={(e) => { setMotivo(e.target.value); if (error) setError(""); }}
        rows={3}
        maxLength={MOTIVO_ANULACION_MAX}
        disabled={ocupado}
        aria-invalid={error ? true : undefined}
        className={`${inputCls} resize-none`}
      />
      {error && <p role="alert" className="mt-2 text-sm font-medium text-rose-700 dark:text-rose-300">{error}</p>}

      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} disabled={ocupado} className={botonSecundario}>Cancelar</button>
        <button type="button" onClick={() => void anular()} disabled={ocupado} className={botonPeligro}>
          {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Ban size={15} aria-hidden="true" />}
          Anular baja
        </button>
      </div>
    </Dialogo>
  );
}
