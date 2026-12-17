import Link from "next/link";
import { useState } from "react";
import { Ban, CircleCheckBig, FileX2, Inbox, Pencil, Send } from "lucide-react";
import { Vacio, botonPrimario, botonTexto, botonTextoAnula, tarjeta } from "@/components/sis/ui";
import { RUTA_ENTREGAR_CERTIFICACIONES, entregaCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { nombreCertificacion, type Certificacion } from "@/lib/certificacionesRnpn";
import { FilaCertificacion } from "./FilaCertificacion";
import { rutaCorregir, type AccionEnDialogo } from "./FichaCertificacion";

const casilla = "size-[1.125rem] shrink-0 cursor-pointer accent-blue-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500";

interface Props {
  lista: Certificacion[];
  hoy: string;
  onAbrir: (c: Certificacion) => void;
  onAccion: (accion: AccionEnDialogo, certificaciones: Certificacion[]) => void;
}

/** Lo que espera algo: primero lo que le toca a quien mira y después lo que espera a la otra área. */
export function Pendientes({ lista, rol, ...acciones }: Props & { rol: string | undefined }) {
  const porConfirmar = lista.filter((c) => c.estado === "entregada");
  const noRecibidas = lista.filter((c) => c.estado === "no_recibida");
  return entregaCertificaciones(rol)
    ? <DeTrabajoSocial {...acciones} porConfirmar={porConfirmar} noRecibidas={noRecibidas} />
    : <DeEsdomed {...acciones} porConfirmar={porConfirmar} noRecibidas={noRecibidas} />;
}

type Reparto = Omit<Props, "lista"> & { porConfirmar: Certificacion[]; noRecibidas: Certificacion[] };

function DeTrabajoSocial({ porConfirmar, noRecibidas, hoy, onAbrir, onAccion }: Reparto) {
  if (porConfirmar.length + noRecibidas.length === 0) {
    return (
      <Vacio icono={Inbox} titulo="Nada pendiente">
        <Link prefetch={false} href={RUTA_ENTREGAR_CERTIFICACIONES} className={botonPrimario}>
          <Send size={16} aria-hidden="true" />Reportar entrega
        </Link>
      </Vacio>
    );
  }
  const fila = (c: Certificacion) => (
    <FilaCertificacion key={c.id} certificacion={c} hoy={hoy} onAbrir={() => onAbrir(c)}>
      <Link prefetch={false} href={rutaCorregir(c.id)} className={botonTexto}>
        {c.estado === "no_recibida"
          ? <><Send size={13} aria-hidden="true" />Entregar de nuevo</>
          : <><Pencil size={13} aria-hidden="true" />Corregir</>}
      </Link>
      <button type="button" onClick={() => onAccion("anular", [c])} className={botonTextoAnula}>
        <Ban size={13} aria-hidden="true" />Anular
      </button>
    </FilaCertificacion>
  );
  return (
    <div className="space-y-6">
      {noRecibidas.length > 0 && <Grupo titulo="ESDOMED no las recibió" n={noRecibidas.length}>{noRecibidas.map(fila)}</Grupo>}
      {porConfirmar.length > 0 && <Grupo titulo="Esperan que ESDOMED las confirme" n={porConfirmar.length}>{porConfirmar.map(fila)}</Grupo>}
    </div>
  );
}

function DeEsdomed({ porConfirmar, noRecibidas, ...acciones }: Reparto) {
  return (
    <div className="space-y-6">
      {porConfirmar.length > 0
        ? <PorConfirmar {...acciones} lista={porConfirmar} />
        : <Vacio icono={Inbox} titulo="Ninguna certificación por confirmar" />}
      {noRecibidas.length > 0 && (
        <Grupo titulo="No recibidas: Trabajo Social las corrige o las entrega de nuevo" n={noRecibidas.length}>
          {noRecibidas.map((c) => <FilaCertificacion key={c.id} certificacion={c} hoy={acciones.hoy} onAbrir={() => acciones.onAbrir(c)} />)}
        </Grupo>
      )}
    </div>
  );
}

/** ESDOMED marca las que tiene en la mano y las confirma juntas. */
function PorConfirmar({ lista, hoy, onAbrir, onAccion }: Props) {
  const [elegidas, setElegidas] = useState<ReadonlySet<string>>(new Set());
  // Las que otra persona ya confirmó salen de la lista, y también de lo marcado.
  const marcadas = lista.filter((c) => elegidas.has(c.id));
  const todas = marcadas.length === lista.length;

  const alternar = (id: string) => setElegidas((antes) => {
    const nuevas = new Set(antes);
    if (!nuevas.delete(id)) nuevas.add(id);
    return nuevas;
  });

  return (
    <section className={`${tarjeta} @container overflow-clip`} aria-label="Por confirmar">
      {/* Fija arriba: con una entrega larga el botón sigue a la mano. */}
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900">
        <label className="flex min-h-9 cursor-pointer items-center gap-3 text-sm font-semibold text-slate-700 dark:text-slate-200">
          <input
            type="checkbox"
            checked={todas}
            ref={(el) => { if (el) el.indeterminate = marcadas.length > 0 && !todas; }}
            onChange={() => setElegidas(todas ? new Set() : new Set(lista.map((c) => c.id)))}
            className={casilla}
          />
          {marcadas.length === 0 ? "Marcar todas" : marcadas.length === 1 ? "1 marcada" : `${marcadas.length} marcadas`}
        </label>
        <button type="button" disabled={marcadas.length === 0} onClick={() => onAccion("recibir", marcadas)} className={botonPrimario}>
          <CircleCheckBig size={16} aria-hidden="true" />Confirmar recibido
        </button>
      </div>
      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {lista.map((c) => (
          <FilaCertificacion
            key={c.id}
            certificacion={c}
            hoy={hoy}
            onAbrir={() => onAbrir(c)}
            marca={(
              // Se puede tocar más allá de la casilla: en celular se marca con el pulgar.
              <label className="-m-2.5 flex cursor-pointer self-start p-2.5">
                <input
                  type="checkbox"
                  checked={elegidas.has(c.id)}
                  onChange={() => alternar(c.id)}
                  aria-label={`${nombreCertificacion(c)} de ${c.paciente}`}
                  className={casilla}
                />
              </label>
            )}
          >
            <button type="button" onClick={() => onAccion("no_recibida", [c])} className={botonTextoAnula}>
              <FileX2 size={13} aria-hidden="true" />No recibida
            </button>
          </FilaCertificacion>
        ))}
      </ul>
    </section>
  );
}

function Grupo({ titulo, n, children }: { titulo: string; n: number; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        {titulo} <span className="font-normal tabular-nums text-slate-500 dark:text-slate-400">({n})</span>
      </h2>
      <div className={`${tarjeta} @container overflow-hidden`}>
        <ul className="divide-y divide-slate-100 dark:divide-slate-800">{children}</ul>
      </div>
    </section>
  );
}
