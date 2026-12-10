"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, HeartPulse, KeyRound, Mail, Moon, Palette, ShieldCheck, Sun, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { Avatar } from "@/components/cuenta/Avatar";
import { SeccionContactosEmergencia } from "@/components/cuenta/SeccionContactosEmergencia";
import { SeccionFoto } from "@/components/cuenta/SeccionFoto";
import { SeccionCorreo } from "@/components/cuenta/SeccionCorreo";
import { FormCambioContrasena } from "@/components/cuenta/FormCambioContrasena";
import { SeccionSegundoFactor } from "@/components/cuenta/SeccionSegundoFactor";
import { etiquetaRol, puedeTenerPerfil, rutaInicio, servicioOArea } from "@/lib/cuenta";

// Mi perfil: la cuenta de cada persona (datos, contactos de emergencia, foto,
// correo personal, contraseña y apariencia). Página propia, fuera de los portales, para que se
// llegue igual desde cualquier menú (médico, ESDOMED, enfermería, Consulta
// Externa…) con el enlace del Sidebar. Las cuentas compartidas y de pantalla
// no la tienen (lib/cuenta.ts → puedeTenerPerfil).

function Seccion({ id, icon: Icon, titulo, descripcion, children }: {
  id: string;
  icon: LucideIcon;
  titulo: string;
  descripcion?: string;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="scroll-mt-6 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-5 flex items-start gap-3">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-cyan-950/50 dark:text-cyan-300">
          <Icon size={18} />
        </span>
        <div>
          <h2 id={`${id}-titulo`} className="font-heading text-base font-bold text-slate-900 dark:text-slate-100">{titulo}</h2>
          {descripcion && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{descripcion}</p>}
        </div>
      </div>
      {children}
    </section>
  );
}

function Dato({ etiqueta, valor, mono = false }: { etiqueta: string; valor: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{etiqueta}</dt>
      <dd className={`mt-0.5 break-words text-sm text-slate-900 dark:text-slate-100 ${mono ? "font-mono" : ""}`}>{valor}</dd>
    </div>
  );
}

export default function MiPerfilPage() {
  const { user, profile, loading } = useAuth();
  const { dark, toggle } = useTheme();
  const router = useRouter();

  const permitido = puedeTenerPerfil(profile);
  const inicio = rutaInicio(profile?.role);

  // ?2fa=obligatoria: llega desde SegundoFactorGate (rol que la exige).
  const [obligatoria, setObligatoria] = useState(false);
  useEffect(() => {
    try {
      // Lectura post-montaje de la URL (sin useSearchParams, que exigiría Suspense).
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setObligatoria(new URLSearchParams(window.location.search).get("2fa") === "obligatoria");
    } catch { /* noop */ }
  }, []);

  const listo = !loading && !!user && !!profile && permitido;
  // Con #seguridad (u otra sección) en la URL, se baja hasta ella cuando ya
  // se pintó (al cargar, la página todavía muestra el indicador de carga).
  useEffect(() => {
    if (!listo || !window.location.hash) return;
    const t = window.setTimeout(() => {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 50);
    return () => window.clearTimeout(t);
  }, [listo]);

  useEffect(() => {
    if (loading) return;
    if (!user || user.isAnonymous) router.replace("/login");
    else if (profile && !permitido) router.replace(inicio);
  }, [loading, user, profile, permitido, inicio, router]);

  if (loading || !user || !profile || !permitido) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  const servicio = servicioOArea(profile);

  return (
    <div className="min-h-screen bg-slate-50 pb-12 dark:bg-[var(--color-institutional-dark)]">
      {/* Hero institucional */}
      <header className="bg-gradient-to-r from-[#0d2739] via-[#1a4e70] to-[#2b8ca8] pt-safe text-white">
        <div className="mx-auto max-w-3xl px-4 pb-8 pt-4 sm:px-6">
          <Link
            prefetch={false}
            href={inicio}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 -ml-2 text-sm font-medium text-white/85 transition-colors hover:bg-white/10 hover:text-white"
          >
            <ArrowLeft size={16} />
            Volver al sistema
          </Link>
          <div className="mt-5 flex items-center gap-4">
            <Avatar nombre={profile.nombre} fotoUrl={profile.fotoUrl} size="lg" className="ring-4 ring-white/20" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-cyan-100/90">Mi perfil</p>
              <h1 className="mt-0.5 font-heading text-xl font-bold leading-tight sm:text-2xl">{profile.nombre}</h1>
              <p className="mt-1 text-sm text-white/80">{etiquetaRol(profile)}</p>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-3 max-w-3xl space-y-4 px-4 sm:px-6">
        <Seccion id="datos" icon={UserRound} titulo="Tus datos"
          descripcion="Los registra el administrador. Si algo no está bien, pídele que lo corrija.">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Dato etiqueta="Nombre" valor={profile.nombre} />
            <Dato etiqueta="Usuario" valor={profile.username ? `@${profile.username}` : <span className="text-slate-400">Sin usuario (entras con tu correo)</span>} mono={!!profile.username} />
            <Dato etiqueta="Rol" valor={etiquetaRol(profile)} />
            {servicio && <Dato etiqueta={profile.servicios?.length || profile.servicio ? "Servicio" : "Puesto"} valor={servicio} />}
            {profile.jvpm && <Dato etiqueta="JVPM" valor={profile.jvpm} mono />}
            {profile.codigoMarcacion && <Dato etiqueta="Código de marcación" valor={profile.codigoMarcacion} mono />}
          </dl>
        </Seccion>

        <Seccion id="contactos" icon={HeartPulse} titulo="Contactos de emergencia"
          descripcion="Familiares a quienes llamar si te pasa algo en el trabajo. Solo los ven tú y la administración del sistema.">
          <SeccionContactosEmergencia />
        </Seccion>

        <Seccion id="foto" icon={Camera} titulo="Foto de perfil"
          descripcion="Aparece en el menú lateral. Si no subes una, se muestran tus iniciales.">
          <SeccionFoto />
        </Seccion>

        <Seccion id="correo" icon={Mail} titulo="Correo"
          descripcion="Te llegará un enlace para confirmarlo antes de que cambie.">
          <SeccionCorreo />
        </Seccion>

        <Seccion id="contrasena" icon={KeyRound} titulo="Contraseña">
          <div className="max-w-sm">
            <FormCambioContrasena />
          </div>
        </Seccion>

        <Seccion id="seguridad" icon={ShieldCheck} titulo="Verificación en 2 pasos"
          descripcion="Un código de tu celular, además de la contraseña, para entrar al sistema.">
          <SeccionSegundoFactor obligatoria={obligatoria} />
        </Seccion>

        <Seccion id="apariencia" icon={Palette} titulo="Apariencia"
          descripcion="Se guarda en este equipo.">
          <div role="radiogroup" aria-label="Tema" className="inline-flex rounded-xl border border-slate-200 bg-slate-100 p-1 dark:border-slate-700 dark:bg-slate-800">
            {[
              { oscuro: false, label: "Claro", icon: Sun },
              { oscuro: true, label: "Oscuro", icon: Moon },
            ].map(({ oscuro, label, icon: Icono }) => {
              const activo = dark === oscuro;
              return (
                <button
                  key={label}
                  type="button"
                  role="radio"
                  aria-checked={activo}
                  onClick={() => { if (!activo) toggle(); }}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors ${
                    activo
                      ? "bg-white text-blue-800 shadow-sm dark:bg-slate-900 dark:text-cyan-200"
                      : "text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  <Icono size={15} />
                  {label}
                </button>
              );
            })}
          </div>
        </Seccion>
      </main>
    </div>
  );
}
