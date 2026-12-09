"use client";

import { useId, useMemo, useState } from "react";
import { Check, Download, Inbox, Loader2, SearchX, UserPlus } from "lucide-react";
import { fechaHoraRegistro, hoyElSalvador } from "@/lib/sisFormato";
import {
  ESTADOS_SOLICITUD_SIS, cargoSolicitud, coincideSolicitudUsuario, contarPorEstado, documentoSolicitud,
  esSolicitudMedica, especialidadSolicitud, filasExcelCreados, filtrarPorEstado, tipoDocumentoSolicitud,
  type FiltroEstado, type SolicitudUsuarioSis,
} from "@/lib/solicitudesSisBandeja";
import { ESTADO_SOLICITUD_SIS_LABEL, type EstadoSolicitudSis } from "@/lib/solicitudesUsuarioSis";
import { mensajeError, useAvisoTemporal, useDatosSis, useSis } from "./api";
import { BarraBandeja, ElegirEstado, FilaBandeja, RespaldoLlave, useFiltroBandeja } from "./bandeja";
import {
  Aviso, Dato, Ficha, FilasCargando, Pastilla, Vacio, botonPrimario, botonSecundario, etiquetaCls, inputCls, tarjeta,
  type TonoPastilla,
} from "./ui";

// Bandeja de solicitudes de usuario SIS. Quien gestiona el SIS (admin y
// asistente ESDOMED) anota el avance y respalda la llave; DIMES solo consulta.

const RUTA = "/api/solicitudes-usuarios-sis";
const SIN_SOLICITUDES: SolicitudUsuarioSis[] = [];

const TONO: Record<EstadoSolicitudSis, TonoPastilla> = {
  pendiente: "pendiente", en_proceso: "proceso", creado: "exito", rechazado: "error",
};

const FILTROS: { id: FiltroEstado<EstadoSolicitudSis>; label: string }[] = [
  { id: "pendiente", label: "Pendientes" },
  { id: "en_proceso", label: "En proceso" },
  { id: "creado", label: "Creados en SIS" },
  { id: "rechazado", label: "Rechazados" },
  { id: "todas", label: "Todas" },
];

export function BandejaUsuariosSis({ gestiona }: { gestiona: boolean }) {
  const { datos, sinDatos, cargando, error, recargar } = useDatosSis<SolicitudUsuarioSis[]>(RUTA, "No se pudieron cargar las solicitudes.");
  const { filtro, busqueda, buscar, elegir } = useFiltroBandeja<EstadoSolicitudSis>(gestiona ? "pendiente" : "todas");
  const lista = datos ?? SIN_SOLICITUDES;
  const [abierta, setAbierta] = useState<string | null>(null);
  const [aviso, avisar] = useAvisoTemporal();
  const [exportando, setExportando] = useState(false);
  const [errorExcel, setErrorExcel] = useState("");

  const coinciden = useMemo(() => lista.filter((s) => coincideSolicitudUsuario(s, busqueda)), [lista, busqueda]);
  const conteo = useMemo(() => contarPorEstado(coinciden, ESTADOS_SOLICITUD_SIS), [coinciden]);
  const visibles = useMemo(() => filtrarPorEstado(coinciden, filtro), [coinciden, filtro]);
  const seleccionada = abierta ? lista.find((s) => s.id === abierta) ?? null : null;

  // Exporta lo que se está viendo en "Creados en SIS" (respeta la búsqueda).
  const exportar = async () => {
    if (visibles.length === 0) return;
    setExportando(true);
    setErrorExcel("");
    try {
      const XLSX = await import("xlsx");
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasExcelCreados(visibles)), "Creados en SIS");
      XLSX.writeFile(libro, `solicitudes_sis_creados_${hoyElSalvador()}.xlsx`);
    } catch {
      setErrorExcel("No se pudo generar el archivo de Excel.");
    } finally {
      setExportando(false);
    }
  };

  const guardada = (texto: string) => {
    setAbierta(null);
    avisar(texto);
    recargar();
  };

  return (
    <div className="space-y-4">
      <BarraBandeja<EstadoSolicitudSis>
        opciones={FILTROS.map((f) => ({ ...f, n: conteo[f.id], pendiente: f.id === "pendiente" }))}
        filtro={filtro}
        onFiltro={elegir}
        busqueda={busqueda}
        onBuscar={buscar}
        textoBuscar="Buscar por nombre, documento, cargo, servicio o usuario"
        cargando={cargando}
        onActualizar={recargar}
      >
        {filtro === "creado" && (
          <button type="button" onClick={() => void exportar()} disabled={exportando || visibles.length === 0} className={botonSecundario}>
            {exportando ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <Download size={14} aria-hidden="true" />}
            Excel
          </button>
        )}
      </BarraBandeja>

      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {(error || errorExcel) && <Aviso tipo="error">{error || errorExcel}</Aviso>}

      {sinDatos ? (
        <FilasCargando etiqueta="Cargando solicitudes" />
      ) : visibles.length > 0 ? (
        <ul className={`${tarjeta} divide-y divide-slate-100 overflow-hidden dark:divide-slate-800`}>
          {visibles.map((s) => (
            <FilaBandeja
              key={s.id}
              titulo={s.nombre}
              marcas={(
                <>
                  {filtro === "todas" && <Pastilla tono={TONO[s.estado]}>{ESTADO_SOLICITUD_SIS_LABEL[s.estado]}</Pastilla>}
                  {s.llavesSisEnviadasEn && <Pastilla tono="neutro">Llaves enviadas</Pastilla>}
                </>
              )}
              lineas={[
                [cargoSolicitud(s), especialidadSolicitud(s), s.servicio].filter(Boolean).join(" · "),
                [`${tipoDocumentoSolicitud(s)} ${documentoSolicitud(s)}`, s.correo, s.telefono].filter(Boolean).join(" · "),
              ]}
              fecha={fechaHoraRegistro(s.creadoEn)}
              extra={s.usuarioSis ? `Usuario ${s.usuarioSis}` : undefined}
              onAbrir={() => setAbierta(s.id)}
            />
          ))}
        </ul>
      ) : !error && (
        busqueda.trim() ? (
          <Vacio
            icono={SearchX}
            titulo={filtro !== "todas" && conteo.todas > 0
              ? `Sin resultados en ${FILTROS.find((f) => f.id === filtro)?.label.toLowerCase()}`
              : `Sin resultados para «${busqueda.trim()}»`}
          >
            {filtro !== "todas" && conteo.todas > 0
              ? <button type="button" onClick={() => elegir("todas")} className={botonSecundario}>Ver en todas ({conteo.todas})</button>
              : <button type="button" onClick={() => buscar("")} className={botonSecundario}>Borrar la búsqueda</button>}
          </Vacio>
        ) : (
          <Vacio
            icono={Inbox}
            titulo={filtro === "pendiente" ? "Sin solicitudes pendientes" : filtro === "todas" ? "Aún no hay solicitudes" : "Sin solicitudes en este estado"}
          />
        )
      )}

      {seleccionada && (
        <FichaSolicitud
          key={seleccionada.id}
          solicitud={seleccionada}
          gestiona={gestiona}
          onCerrar={() => setAbierta(null)}
          onGuardada={guardada}
          onActualizada={recargar}
        />
      )}
    </div>
  );
}

function FichaSolicitud({ solicitud: s, gestiona, onCerrar, onGuardada, onActualizada }: {
  solicitud: SolicitudUsuarioSis;
  gestiona: boolean;
  onCerrar: () => void;
  /** Quedó guardado: se cierra la ficha y se avisa. */
  onGuardada: (aviso: string) => void;
  /** Cambió algo pero la ficha sigue abierta: solo se pone al día la lista. */
  onActualizada: () => void;
}) {
  const { llamar, subir, descargar } = useSis();
  const [estado, setEstado] = useState(s.estado);
  const [usuarioSis, setUsuarioSis] = useState(s.usuarioSis ?? "");
  const [nota, setNota] = useState(s.notaAdmin ?? "");
  const [llavesEnviadas, setLlavesEnviadas] = useState(Boolean(s.llavesSisEnviadasEn));
  const [archivo, setArchivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const idUsuario = useId();
  const idNota = useId();
  const idSeguimiento = useId();

  const llavesRegistradas = Boolean(s.llavesSisEnviadasEn);
  const medica = esSolicitudMedica(s);

  const cambiarEstado = (nuevo: EstadoSolicitudSis) => {
    setEstado(nuevo);
    if (nuevo !== "creado") {
      // Las llaves van después de crear el usuario: fuera de "creado" no hay qué adjuntar ni marcar.
      setArchivo(null);
      if (!llavesRegistradas) setLlavesEnviadas(false);
    }
  };

  const guardar = async () => {
    setOcupado(true);
    setError("");
    try {
      await llamar(`${RUTA}/${s.id}`, "PATCH", { estado, usuarioSis, notaAdmin: nota, llavesSisEnviadas: llavesEnviadas });
    } catch (e) {
      setError(mensajeError(e, "No se pudo guardar el seguimiento."));
      setOcupado(false);
      return;
    }
    if (archivo) {
      try {
        await subir(`${RUTA}/${s.id}/llave`, archivo);
      } catch (e) {
        // El seguimiento ya quedó: la lista se pone al día y la ficha sigue abierta para reintentar el archivo.
        onActualizada();
        setError(`El seguimiento se guardó, pero la llave no se adjuntó. ${mensajeError(e, "")}`.trim());
        setOcupado(false);
        return;
      }
    }
    onGuardada(`Seguimiento guardado: ${s.nombre}.`);
  };

  const bajar = async () => {
    setOcupado(true);
    setError("");
    try {
      await descargar(`${RUTA}/${s.id}/llave`, s.llaveSisArchivoNombre || "llave-sis");
    } catch (e) {
      setError(mensajeError(e, "No se pudo descargar la llave."));
    } finally {
      setOcupado(false);
    }
  };

  const eliminar = async () => {
    setOcupado(true);
    setError("");
    try {
      await llamar(`${RUTA}/${s.id}/llave`, "DELETE");
      onGuardada(`Respaldo de llave eliminado: ${s.nombre}.`);
    } catch (e) {
      setError(mensajeError(e, "No se pudo eliminar la llave."));
      setOcupado(false);
    }
  };

  return (
    <Ficha
      icono={UserPlus}
      titulo={s.nombre}
      detalle={(
        <>
          <span>Solicitada {fechaHoraRegistro(s.creadoEn)}</span>
          <Pastilla tono={TONO[s.estado]}>{ESTADO_SOLICITUD_SIS_LABEL[s.estado]}</Pastilla>
        </>
      )}
      ocupado={ocupado}
      onCerrar={onCerrar}
      pie={gestiona ? (
        <>
          {error && <div className="basis-full"><Aviso tipo="error">{error}</Aviso></div>}
          <button type="button" onClick={onCerrar} disabled={ocupado} className={botonSecundario}>Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={ocupado} className={botonPrimario}>
            {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            Guardar seguimiento
          </button>
        </>
      ) : (
        <button type="button" onClick={onCerrar} className={botonSecundario}>Cerrar</button>
      )}
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
        <Dato etiqueta={tipoDocumentoSolicitud(s)}>{documentoSolicitud(s)}</Dato>
        <Dato etiqueta="Teléfono">{s.telefono || "—"}</Dato>
        <Dato etiqueta="Correo">{s.correo || "—"}</Dato>
        <Dato etiqueta="Cargo">{cargoSolicitud(s)}</Dato>
        <Dato etiqueta="Junta / registro">{s.numeroJunta || "—"}</Dato>
        <Dato etiqueta="Usuario SIS previo">{s.yaTuvoUsuario === "si" ? "Sí" : "No"}</Dato>
        <Dato etiqueta="Especialidad">{especialidadSolicitud(s) || "No aplica"}</Dato>
        <Dato etiqueta="Médico residente">{s.esResidente === "si" ? "Sí" : "No"}</Dato>
        <Dato etiqueta="Servicio">{s.servicio || (s.servicioNoListado ? "No está en la lista del SIS (p. ej. Radiología)" : "—")}</Dato>
        <Dato etiqueta="Autoriza">{s.autorizadoPor || "—"}</Dato>
        {!gestiona && <Dato etiqueta="Usuario asignado en SIS">{s.usuarioSis || "—"}</Dato>}
        {llavesRegistradas && (
          <Dato etiqueta="Llaves SIS enviadas">
            {[s.llavesSisEnviadasPorNombre, fechaHoraRegistro(s.llavesSisEnviadasEn)].filter(Boolean).join(" · ")}
          </Dato>
        )}
      </dl>

      {gestiona && (
        <section className="space-y-4" aria-labelledby={idSeguimiento}>
          <h3 id={idSeguimiento} className="text-xs font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">Seguimiento</h3>

          <ElegirEstado estados={ESTADOS_SOLICITUD_SIS} etiquetas={ESTADO_SOLICITUD_SIS_LABEL} valor={estado} onChange={cambiarEstado} disabled={ocupado} />

          <div>
            <label htmlFor={idUsuario} className={etiquetaCls}>Usuario asignado en SIS</label>
            <input
              id={idUsuario}
              value={usuarioSis}
              onChange={(e) => setUsuarioSis(e.target.value)}
              maxLength={80}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={ocupado}
              placeholder="Opcional"
              className={inputCls}
            />
          </div>

          {medica && (
            <div className="space-y-3">
              <label className={`flex items-start gap-3 rounded-xl border border-slate-200 p-3 dark:border-slate-800 ${
                llavesRegistradas || estado !== "creado" ? "" : "cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40"
              }`}>
                <input
                  type="checkbox"
                  checked={llavesEnviadas}
                  disabled={llavesRegistradas || estado !== "creado" || ocupado}
                  onChange={(e) => setLlavesEnviadas(e.target.checked)}
                  className="mt-0.5 size-4 shrink-0 rounded border-slate-300 accent-cyan-600 disabled:opacity-60"
                />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">Llaves SIS enviadas por correo</span>
                  {!llavesRegistradas && estado !== "creado" && (
                    <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">Disponible al marcar la solicitud como creada en SIS.</span>
                  )}
                </span>
              </label>

              {estado === "creado" && (
                <RespaldoLlave
                  guardado={{
                    nombre: s.llaveSisArchivoNombre,
                    tamano: s.llaveSisArchivoTamano,
                    subidoPor: s.llaveSisArchivoSubidoPorNombre,
                    subidoEn: s.llaveSisArchivoSubidoEn,
                  }}
                  elegido={archivo}
                  onElegir={(nuevo) => { setArchivo(nuevo); if (nuevo) setLlavesEnviadas(true); }}
                  habilitado
                  motivoBloqueo=""
                  ocupado={ocupado}
                  onDescargar={() => void bajar()}
                  onEliminar={() => void eliminar()}
                />
              )}
            </div>
          )}

          <div>
            <label htmlFor={idNota} className={etiquetaCls}>Nota administrativa</label>
            <textarea
              id={idNota}
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              rows={3}
              maxLength={500}
              disabled={ocupado}
              className={`${inputCls} resize-none`}
            />
          </div>

          {s.estadoActualizadoPorNombre && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Último cambio: {[s.estadoActualizadoPorNombre, s.estadoActualizadoEn ? fechaHoraRegistro(s.estadoActualizadoEn) : ""].filter(Boolean).join(" · ")}
            </p>
          )}
        </section>
      )}
    </Ficha>
  );
}
