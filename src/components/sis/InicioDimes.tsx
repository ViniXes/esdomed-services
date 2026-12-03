"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ChevronRight, MonitorCog, UserPlus, UserX } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotificaciones } from "@/contexts/NotificacionesContext";
import { BannerBienvenida } from "@/components/BannerBienvenida";
import { RUTA_BAJAS_SIS, RUTA_SOLICITUDES_SIS } from "@/lib/accesoSis";
import type { InicioSis } from "@/lib/inicioSis";
import { fechaRegistro } from "@/lib/sisFormato";
import { ESTADO_SOLICITUD_SIS_LABEL, type EstadoSolicitudSis } from "@/lib/solicitudesUsuarioSis";
import { etiquetaTipoUsuario, fechaBajaTexto } from "@/lib/usuariosSisDeshabilitados";
import { useDatosSis } from "./api";
import { Aviso, Pastilla, botonTexto, tarjeta, type TonoPastilla } from "./ui";

// Inicio de DIMES: misma familia que el Inicio de los portales de área. Las
// solicitudes pendientes salen del contador que el menú ya escucha (sin
// lecturas extra); lo demás, de una sola llamada a `/api/sis/inicio`.

const TONO: Record<EstadoSolicitudSis, TonoPastilla> = {
  pendiente: "pendiente", en_proceso: "proceso", creado: "exito", rechazado: "error",
};

const cintillo = "text-xs font-semibold uppercase tracking-widest text-slate-500 dark:text-slate-400";
const tarjetaEnlace =
  "group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-lg hover:shadow-cyan-950/5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 motion-reduce:transition-none motion-reduce:hover:translate-y-0 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-cyan-800 dark:hover:shadow-none";

function saludo(): string {
  const h = new Date().getHours();
  if (h < 12) return "Buenos días";
  if (h < 19) return "Buenas tardes";
  return "Buenas noches";
}

export function InicioDimes() {
  const { profile } = useAuth();
  const { pendientes } = useNotificaciones();
  const { datos, sinDatos, error, recargar } = useDatosSis<InicioSis>("/api/sis/inicio", "No se pudo cargar el resumen del SIS.");

  // El contador de pendientes es en vivo. Si cambia con el resumen ya en pantalla
  // (entró una solicitud o se atendió una), las listas se traen de nuevo.
  const conteoVisto = useRef<number | null>(null);
  useEffect(() => {
    if (!datos) return;
    if (conteoVisto.current !== null && conteoVisto.current !== pendientes.solicitudesSis) recargar();
    conteoVisto.current = pendientes.solicitudesSis;
  }, [datos, pendientes.solicitudesSis, recargar]);

  return (
    <div className="mx-auto max-w-6xl space-y-7 p-4 md:p-6">
      <BannerBienvenida usuarioId={profile?.uid}>
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-cyan-100/80">{saludo()},</p>
            <h1 className="mt-0.5 font-heading text-2xl font-bold tracking-tight md:text-3xl">{profile?.nombre}</h1>
            <p className="mt-2 text-sm text-cyan-50/80">DIMES · Usuarios del SIS</p>
          </div>
          <div className="hidden h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10 text-cyan-50 sm:flex">
            <MonitorCog size={27} strokeWidth={1.7} aria-hidden="true" />
          </div>
        </div>
      </BannerBienvenida>

      <section aria-labelledby="dimes-resumen">
        <h2 id="dimes-resumen" className={`mb-3 ${cintillo}`}>Usuarios del SIS</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Cifra
            href={RUTA_SOLICITUDES_SIS}
            icono={UserPlus}
            valor={pendientes.solicitudesSis}
            etiqueta={pendientes.solicitudesSis === 1 ? "Solicitud pendiente" : "Solicitudes pendientes"}
            pendiente
          />
          <Cifra
            href={RUTA_BAJAS_SIS}
            icono={UserX}
            valor={datos ? datos.bajasVigentes : null}
            etiqueta={datos?.bajasVigentes === 1 ? "Usuario deshabilitado" : "Usuarios deshabilitados"}
          />
        </div>
      </section>

      {error && (
        <Aviso tipo="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button type="button" onClick={recargar} className={botonTexto}>Reintentar</button>
          </div>
        </Aviso>
      )}

      {/* Sin resumen (falló la primera carga) no hay listas que mostrar: queda el aviso con Reintentar. */}
      {(datos || !error) && (
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Lista titulo="Últimas solicitudes" href={RUTA_SOLICITUDES_SIS} enlace="Ver todas" cargando={sinDatos} vacio="Aún no hay solicitudes.">
          {datos?.ultimasSolicitudes.map((s) => (
            <li key={s.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{s.nombre}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">{[s.tipoUsuario, s.servicio].filter(Boolean).join(" · ")}</p>
              </div>
              <div className="shrink-0 text-right">
                <Pastilla tono={TONO[s.estado]}>{ESTADO_SOLICITUD_SIS_LABEL[s.estado]}</Pastilla>
                <p className="mt-1 text-xs tabular-nums text-slate-500 dark:text-slate-400">{fechaRegistro(s.creadoEn)}</p>
              </div>
            </li>
          ))}
        </Lista>

        <Lista titulo="Últimas bajas reportadas" href={RUTA_BAJAS_SIS} enlace="Ver todas" cargando={sinDatos} vacio="Aún no se ha reportado ninguna baja.">
          {datos?.ultimasBajas.map((b) => (
            <li key={b.id} className="flex items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{b.nombre}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
                  {etiquetaTipoUsuario(b.tipoUsuario, b.tipoUsuarioEtiqueta)}
                  {b.reportadoPorNombre && ` · reportó ${b.reportadoPorNombre}`}
                </p>
              </div>
              {/* La lista va por orden de reporte; la fecha es la de la baja, y lo dice. */}
              <div className="shrink-0 text-right">
                <p className="text-xs text-slate-500 dark:text-slate-400">Baja SIS</p>
                <p className="mt-0.5 whitespace-nowrap text-sm tabular-nums text-slate-700 dark:text-slate-200">{fechaBajaTexto(b.fechaBaja)}</p>
              </div>
            </li>
          ))}
        </Lista>
      </div>
      )}
    </div>
  );
}

/** Una cifra que lleva a su pantalla. Ámbar solo si es trabajo pendiente y hay alguno. */
function Cifra({ href, icono: Icono, valor, etiqueta, pendiente = false }: {
  href: string; icono: LucideIcon; valor: number | null; etiqueta: string; pendiente?: boolean;
}) {
  const color = valor === null || valor === 0
    ? "text-slate-400 dark:text-slate-500"
    : pendiente
      ? "text-amber-600 dark:text-amber-400"
      : "text-slate-900 dark:text-slate-100";
  return (
    <Link prefetch={false} href={href} className={tarjetaEnlace}>
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-cyan-300">
        <Icono size={20} strokeWidth={1.9} aria-hidden="true" />
      </div>
      <div className="min-w-0 flex-1">
        <p className={`font-heading text-2xl font-bold leading-none tabular-nums ${color}`}>
          {valor === null ? <span className="inline-block h-6 w-8 rounded bg-slate-200 align-middle motion-safe:animate-pulse dark:bg-slate-800" aria-label="Cargando" /> : valor}
        </p>
        <p className="mt-1.5 text-sm font-medium text-slate-700 dark:text-slate-200">{etiqueta}</p>
      </div>
      <ChevronRight size={16} className="shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-600 dark:text-slate-600 dark:group-hover:text-cyan-300" aria-hidden="true" />
    </Link>
  );
}

/** Lo último de una lista, con la salida a la pantalla completa. */
function Lista({ titulo, href, enlace, cargando, vacio, children }: {
  titulo: string; href: string; enlace: string; cargando: boolean; vacio: string; children?: React.ReactNode[];
}) {
  const hay = Array.isArray(children) && children.length > 0;
  return (
    <section>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className={cintillo}>{titulo}</h2>
        <Link
          prefetch={false}
          href={href}
          className="inline-flex items-center gap-0.5 rounded-lg text-xs font-semibold text-cyan-700 transition-colors hover:text-cyan-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-500 dark:text-cyan-300 dark:hover:text-cyan-100"
        >
          {enlace}<ChevronRight size={14} aria-hidden="true" />
        </Link>
      </div>
      {cargando ? (
        <div className={`${tarjeta} divide-y divide-slate-100 dark:divide-slate-800`} role="status" aria-label="Cargando">
          {[0, 1, 2].map((i) => (
            <div key={i} className="space-y-2 px-4 py-3.5 motion-safe:animate-pulse">
              <div className="h-3.5 w-1/2 rounded bg-slate-200 dark:bg-slate-800" />
              <div className="h-3 w-2/3 rounded bg-slate-100 dark:bg-slate-800/60" />
            </div>
          ))}
        </div>
      ) : hay ? (
        <ul className={`${tarjeta} divide-y divide-slate-100 overflow-hidden dark:divide-slate-800`}>{children}</ul>
      ) : (
        <p className={`${tarjeta} px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400`}>{vacio}</p>
      )}
    </section>
  );
}
