"use client";

import Link from "next/link";
import { Lock, Paperclip, Pencil, Printer } from "lucide-react";
import type { TramitePersonal } from "@/types";
import { rutaHojaInconsistencia } from "@/lib/inconsistenciasMarcacion/formato";
import { docsDeTramite, faltaRecibidoRrhh } from "@/lib/tramitesPersonal";
import { admiteControlLicencia, esperaAprobacionParaLicencia, rutaControlLicencia } from "@/lib/tramites/controlLicencia";
import { botonPrimario, botonSecundario } from "@/components/sis/ui";
import { TramiteDetalleModal } from "./TramiteDetalleModal";

// Ficha de un trámite propio: la misma de Gestión de trámites, con lo que la
// persona puede hacer según el estado. Un aprobado no se reabre: solo se
// gestiona su respaldo escaneado. Un anulado solo se lee.

export function FichaMiTramite({ tramite: t, onClose, onAnexar, onEditar }: {
  tramite: TramitePersonal;
  onClose: () => void;
  onAnexar: (t: TramitePersonal) => void;
  onEditar: (t: TramitePersonal) => void;
}) {
  const anexar = (texto: string, clase: string) => (
    <button type="button" onClick={() => onAnexar(t)} className={clase}>
      <Paperclip size={15} aria-hidden="true" /> {texto}
    </button>
  );

  let acciones = null;
  if (faltaRecibidoRrhh(t) && t.reclamoMarcacion) {
    acciones = (
      <>
        <Link
          href={rutaHojaInconsistencia(t.reclamoMarcacion.periodo, t.reclamoMarcacion.dias.map((d) => d.fecha))}
          prefetch={false}
          className={botonSecundario}
        >
          <Printer size={15} aria-hidden="true" /> Ver hoja
        </Link>
        {anexar("Anexar foto", botonPrimario)}
      </>
    );
  } else if (t.estado === "aprobado") {
    const conFormato = admiteControlLicencia(t) && t.id;
    acciones = (
      <>
        {anexar(docsDeTramite(t).length > 0 ? "Documentos" : "Adjuntar", conFormato ? botonSecundario : botonPrimario)}
        {conFormato && t.id && (
          <Link href={rutaControlLicencia([t.id])} prefetch={false} className={botonPrimario}>
            <Printer size={15} aria-hidden="true" /> Formato de licencia
          </Link>
        )}
      </>
    );
  } else if (t.estado !== "anulado") {
    const rechazado = t.estado === "rechazado";
    acciones = (
      <>
        {esperaAprobacionParaLicencia(t) && (
          // Sin aprobar no hay formato: se avisa para que no lo busquen.
          <p className="mr-auto flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <Lock size={13} className="shrink-0" aria-hidden="true" /> El formato de licencia se habilita al aprobarse
          </p>
        )}
        <button type="button" onClick={() => onEditar(t)} className={rechazado ? botonPrimario : botonSecundario}>
          <Pencil size={15} aria-hidden="true" /> {rechazado ? "Corregir y reenviar" : "Editar"}
        </button>
      </>
    );
  }

  return <TramiteDetalleModal tramite={t} onClose={onClose} propio pie={acciones} />;
}
