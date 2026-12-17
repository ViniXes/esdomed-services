"use client";

import Link from "next/link";
import { FileBadge } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useDatosSis } from "@/components/sis/api";
import { Pastilla } from "@/components/sis/ui";
import { RUTA_CERTIFICACIONES, veCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import { esExpediente } from "@/lib/unificacionesExpediente";
import { NOMBRE_ESTADO_CERTIFICACION, nombreCertificacion, textoUbicacion, type Certificacion } from "@/lib/certificacionesRnpn";
import { TONO_ESTADO } from "./FilaCertificacion";

/**
 * En Buscar paciente: las certificaciones del RNPN que tiene y dónde están. Solo
 * para ESDOMED y Trabajo Social; sin certificaciones no pinta nada.
 */
export function CertificacionesDelPaciente({ expediente }: { expediente: string }) {
  const { profile } = useAuth();
  const { datos, error } = useDatosSis<{ certificaciones: Certificacion[] }>(
    `/api/certificaciones-rnpn/consulta?expediente=${encodeURIComponent(expediente)}`,
    "No se pudo revisar si tiene certificaciones del RNPN.",
    veCertificaciones(profile?.role) && esExpediente(expediente),
  );
  if (error) return <p className="text-xs text-slate-500 dark:text-slate-400">{error}</p>;
  if (!datos?.certificaciones.length) return null;
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <FileBadge size={16} className="text-blue-700 dark:text-blue-300" aria-hidden="true" />Certificaciones RNPN
        </h2>
        <Link
          prefetch={false}
          href={RUTA_CERTIFICACIONES}
          className="rounded text-xs font-semibold text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 dark:text-blue-300"
        >
          Abrir certificaciones
        </Link>
      </div>
      <ul className="mt-3 space-y-2.5">
        {datos.certificaciones.map((c) => (
          <li key={c.id} className="text-sm">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-medium text-slate-900 dark:text-slate-100">{nombreCertificacion(c)}</span>
              <Pastilla tono={TONO_ESTADO[c.estado]}>{NOMBRE_ESTADO_CERTIFICACION[c.estado]}</Pastilla>
            </span>
            <span className="block text-xs text-slate-600 dark:text-slate-300">
              {c.ubicacion ? textoUbicacion(c.ubicacion) : `Entregada el ${fechaBajaTexto(c.fechaEntrega)}`}
              {c.expediente !== expediente && ` · registrada con el expediente ${c.expediente}`}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
