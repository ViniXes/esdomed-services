"use client";

import { useId, useMemo, useState } from "react";
import { Check, Inbox, KeyRound, Loader2, SearchX } from "lucide-react";
import type { EstadoSolicitudLlaveSis } from "@/types";
import { fechaHoraRegistro } from "@/lib/sisFormato";
import { ESTADO_SOLICITUD_LLAVE_SIS_LABEL } from "@/lib/solicitudesLlavesSis";
import {
  ESTADOS_REPOSICION_SIS, admiteRespaldoReposicion, coincideReposicion, contarPorEstado, filtrarPorEstado, serviciosReposicion,
  type FiltroEstado, type SolicitudReposicionSis,
} from "@/lib/solicitudesSisBandeja";
import { mensajeError, useAvisoTemporal, useDatosSis, useSis } from "./api";
import { BarraBandeja, ElegirEstado, FilaBandeja, RespaldoLlave, useFiltroBandeja } from "./bandeja";
import {
  Aviso, Dato, Ficha, FilasCargando, Pastilla, Vacio, botonPrimario, botonSecundario, etiquetaCls, inputCls, tarjeta,
  type TonoPastilla,
} from "./ui";

// Bandeja de reposiciones de firma médica: el médico pide que le repongan su
// llave SIS y quien gestiona el SIS la genera, la respalda y la entrega.

const RUTA = "/api/solicitudes-reposicion-llave-sis";
const SIN_SOLICITUDES: SolicitudReposicionSis[] = [];

const TONO: Record<EstadoSolicitudLlaveSis, TonoPastilla> = {
  pendiente: "pendiente", en_proceso: "proceso", llave_generada: "listo", entregada: "exito", rechazada: "error",
};

const FILTROS: { id: FiltroEstado<EstadoSolicitudLlaveSis>; label: string }[] = [
  { id: "pendiente", label: "Pendientes" },
  { id: "en_proceso", label: "En proceso" },
  { id: "llave_generada", label: "Llave generada" },
  { id: "entregada", label: "Entregadas" },
  { id: "rechazada", label: "Rechazadas" },
  { id: "todas", label: "Todas" },
];

export function BandejaReposicionesSis() {
  const { datos, sinDatos, cargando, error, recargar } = useDatosSis<SolicitudReposicionSis[]>(RUTA, "No se pudieron cargar las reposiciones.");
  const { filtro, busqueda, buscar, elegir } = useFiltroBandeja<EstadoSolicitudLlaveSis>("pendiente");
  const lista = datos ?? SIN_SOLICITUDES;
  const [abierta, setAbierta] = useState<string | null>(null);
  const [aviso, avisar] = useAvisoTemporal();

  const coinciden = useMemo(() => lista.filter((s) => coincideReposicion(s, busqueda)), [lista, busqueda]);
  const conteo = useMemo(() => contarPorEstado(coinciden, ESTADOS_REPOSICION_SIS), [coinciden]);
  const visibles = useMemo(() => filtrarPorEstado(coinciden, filtro), [coinciden, filtro]);
  const seleccionada = abierta ? lista.find((s) => s.id === abierta) ?? null : null;

  const guardada = (texto: string) => {
    setAbierta(null);
    avisar(texto);
    recargar();
  };

  return (
    <div className="space-y-4">
      <BarraBandeja<EstadoSolicitudLlaveSis>
        opciones={FILTROS.map((f) => ({ ...f, n: conteo[f.id], pendiente: f.id === "pendiente" }))}
        filtro={filtro}
        onFiltro={elegir}
        busqueda={busqueda}
        onBuscar={buscar}
        textoBuscar="Buscar por médico, JVPM o servicio"
        cargando={cargando}
        onActualizar={recargar}
      />

      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}

      {sinDatos ? (
        <FilasCargando etiqueta="Cargando reposiciones" />
      ) : visibles.length > 0 ? (
        <ul className={`${tarjeta} divide-y divide-slate-100 overflow-hidden dark:divide-slate-800`}>
          {visibles.map((s) => (
            <FilaBandeja
              key={s.id}
              titulo={s.medicoNombre}
              marcas={(
                <>
                  {filtro === "todas" && <Pastilla tono={TONO[s.estado]}>{ESTADO_SOLICITUD_LLAVE_SIS_LABEL[s.estado]}</Pastilla>}
                  {s.llaveSisArchivoNombre && <Pastilla tono="neutro">Respaldo adjunto</Pastilla>}
                </>
              )}
              lineas={[`JVPM ${s.medicoJvpm || "—"} · ${serviciosReposicion(s) || "Sin servicio"}`]}
              fecha={fechaHoraRegistro(s.creadoEn)}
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
            titulo={filtro === "pendiente" ? "Sin reposiciones pendientes" : filtro === "todas" ? "Aún no hay reposiciones" : "Sin reposiciones en este estado"}
          />
        )
      )}

      {seleccionada && (
        <FichaReposicion
          key={seleccionada.id}
          solicitud={seleccionada}
          onCerrar={() => setAbierta(null)}
          onGuardada={guardada}
          onActualizada={recargar}
        />
      )}
    </div>
  );
}

function FichaReposicion({ solicitud: s, onCerrar, onGuardada, onActualizada }: {
  solicitud: SolicitudReposicionSis;
  onCerrar: () => void;
  /** Quedó guardado: se cierra la ficha y se avisa. */
  onGuardada: (aviso: string) => void;
  /** Cambió algo pero la ficha sigue abierta: solo se pone al día la lista. */
  onActualizada: () => void;
}) {
  const { llamar, subir, descargar } = useSis();
  const [estado, setEstado] = useState(s.estado);
  const [nota, setNota] = useState(s.notaAdmin ?? "");
  const [archivo, setArchivo] = useState<File | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const idNota = useId();
  const idSeguimiento = useId();

  const cambiarEstado = (nuevo: EstadoSolicitudLlaveSis) => {
    setEstado(nuevo);
    // Sin llave generada no hay qué respaldar.
    if (!admiteRespaldoReposicion(nuevo)) setArchivo(null);
  };

  const guardar = async () => {
    setOcupado(true);
    setError("");
    try {
      await llamar(`${RUTA}/${s.id}`, "PATCH", { estado, notaAdmin: nota });
    } catch (e) {
      setError(mensajeError(e, "No se pudo guardar la reposición."));
      setOcupado(false);
      return;
    }
    if (archivo) {
      try {
        await subir(`${RUTA}/${s.id}/llave`, archivo);
      } catch (e) {
        // El seguimiento ya quedó: la lista se pone al día y la ficha sigue abierta para reintentar el archivo.
        onActualizada();
        setError(`El seguimiento se guardó, pero el respaldo no se adjuntó. ${mensajeError(e, "")}`.trim());
        setOcupado(false);
        return;
      }
    }
    onGuardada(`Seguimiento guardado: ${s.medicoNombre}.`);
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
      onGuardada(`Respaldo de llave eliminado: ${s.medicoNombre}.`);
    } catch (e) {
      setError(mensajeError(e, "No se pudo eliminar la llave."));
      setOcupado(false);
    }
  };

  return (
    <Ficha
      icono={KeyRound}
      titulo={s.medicoNombre}
      detalle={(
        <>
          <span>Reposición solicitada {fechaHoraRegistro(s.creadoEn)}</span>
          <Pastilla tono={TONO[s.estado]}>{ESTADO_SOLICITUD_LLAVE_SIS_LABEL[s.estado]}</Pastilla>
        </>
      )}
      ocupado={ocupado}
      onCerrar={onCerrar}
      pie={(
        <>
          {error && <div className="basis-full"><Aviso tipo="error">{error}</Aviso></div>}
          <button type="button" onClick={onCerrar} disabled={ocupado} className={botonSecundario}>Cancelar</button>
          <button type="button" onClick={() => void guardar()} disabled={ocupado} className={botonPrimario}>
            {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}
            Guardar seguimiento
          </button>
        </>
      )}
    >
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-800/40">
        <Dato etiqueta="JVPM">{s.medicoJvpm || "—"}</Dato>
        <Dato etiqueta="Servicio">{serviciosReposicion(s) || "—"}</Dato>
        {s.llaveGeneradaEn && (
          <Dato etiqueta="Llave generada por">
            {[s.llaveGeneradaPorNombre, fechaHoraRegistro(s.llaveGeneradaEn)].filter(Boolean).join(" · ")}
          </Dato>
        )}
        {s.llaveSisEntregadaEn && (
          <Dato etiqueta="Entregada por">
            {[s.llaveSisEntregadaPorNombre, fechaHoraRegistro(s.llaveSisEntregadaEn)].filter(Boolean).join(" · ")}
          </Dato>
        )}
      </dl>

      <section className="space-y-4" aria-labelledby={idSeguimiento}>
        <h3 id={idSeguimiento} className="text-xs font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400">Seguimiento</h3>

        <ElegirEstado estados={ESTADOS_REPOSICION_SIS} etiquetas={ESTADO_SOLICITUD_LLAVE_SIS_LABEL} valor={estado} onChange={cambiarEstado} disabled={ocupado} />

        <RespaldoLlave
          guardado={{
            nombre: s.llaveSisArchivoNombre,
            tamano: s.llaveSisArchivoTamano,
            subidoPor: s.llaveSisArchivoSubidoPorNombre,
            subidoEn: s.llaveSisArchivoSubidoEn,
          }}
          elegido={archivo}
          onElegir={setArchivo}
          habilitado={admiteRespaldoReposicion(estado)}
          motivoBloqueo="Disponible al marcar la llave como generada."
          ocupado={ocupado}
          onDescargar={() => void bajar()}
          onEliminar={() => void eliminar()}
        />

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
    </Ficha>
  );
}
