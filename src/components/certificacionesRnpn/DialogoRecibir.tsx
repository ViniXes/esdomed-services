import { useState } from "react";
import { CircleCheckBig, FolderClosed, Loader2 } from "lucide-react";
import { mensajeError } from "@/components/sis/api";
import { Dialogo, botonPrimario, botonSecundario } from "@/components/sis/ui";
import { nombreCertificacion, textoUbicacion, ubicacionCertificacion, type Certificacion } from "@/lib/certificacionesRnpn";

/** ESDOMED confirma que tiene el papel y lo archiva. El sitio no se pregunta: sale del año de la entrega. */
export function DialogoRecibir({ certificaciones, onConfirmar, onCerrar }: {
  certificaciones: Certificacion[];
  /** Lanza si no se pudo. */
  onConfirmar: () => Promise<void>;
  onCerrar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState("");
  const sitios = [...new Set(certificaciones.map((c) => textoUbicacion(ubicacionCertificacion(c.fechaEntrega))))];
  const una = certificaciones.length === 1;

  const confirmar = async () => {
    setOcupado(true);
    setError("");
    try {
      await onConfirmar();
    } catch (e) {
      setError(mensajeError(e));
      setOcupado(false);
    }
  };

  return (
    <Dialogo etiqueta="Confirmar recibido" onCerrar={ocupado ? undefined : onCerrar} alineado="izquierda">
      <h2 className="font-heading text-lg font-bold text-slate-900 dark:text-slate-100">
        {una ? "¿Recibiste esta certificación?" : `¿Recibiste estas ${certificaciones.length} certificaciones?`}
      </h2>
      <ul className="mt-3 max-h-56 space-y-2 overflow-y-auto overscroll-contain">
        {certificaciones.map((c) => (
          <li key={c.id} className="text-sm">
            <span className="block font-semibold text-slate-900 dark:text-slate-100">{nombreCertificacion(c)}</span>
            <span className="block text-slate-600 dark:text-slate-300">
              {c.paciente} · <span className="tabular-nums">{c.expediente}</span>{c.numero && ` · N.º ${c.numero}`}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex gap-2.5 rounded-xl border border-blue-200 bg-blue-50/60 px-4 py-3 text-sm text-slate-800 dark:border-blue-900/60 dark:bg-blue-950/20 dark:text-slate-100">
        <FolderClosed size={16} className="mt-0.5 shrink-0 text-blue-700 dark:text-blue-300" aria-hidden="true" />
        <div>
          <p className="font-semibold">{una ? "Se archiva en" : "Se archivan en"}</p>
          {sitios.map((s) => <p key={s}>{s}</p>)}
        </div>
      </div>
      {error && <p role="alert" className="mt-3 text-sm font-medium text-rose-700 dark:text-rose-300">{error}</p>}
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onCerrar} disabled={ocupado} className={botonSecundario}>Cancelar</button>
        <button type="button" data-foco-inicial onClick={() => void confirmar()} disabled={ocupado} className={botonPrimario}>
          {ocupado ? <Loader2 size={15} className="animate-spin" aria-hidden="true" /> : <CircleCheckBig size={15} aria-hidden="true" />}
          {una ? "Recibida y archivada" : "Recibidas y archivadas"}
        </button>
      </div>
    </Dialogo>
  );
}
