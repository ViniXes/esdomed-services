"use client";

import { useEffect, useState, type FormEvent } from "react";
import { verifyBeforeUpdateEmail } from "firebase/auth";
import { MailCheck, Mail } from "lucide-react";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { esCorreoInterno, normalizarCorreo, validarCorreoPersonal } from "@/lib/cuenta";
import { CampoCodigo } from "@/components/cuenta/CampoCodigo";
import { codigoCompleto, mensajeError2FA, reautenticar, tiene2FA } from "@/lib/segundoFactor";

const INPUT =
  "w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600";

const clavePendiente = (uid: string) => `esdomed:correo_pendiente:${uid}`;

function mensajeError(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  switch (code) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
      return "La contraseña no es correcta.";
    case "auth/email-already-in-use":
      return "Ese correo ya lo usa otra cuenta del sistema.";
    case "auth/invalid-email":
    case "auth/invalid-new-email":
      return "El correo no es válido.";
    case "auth/too-many-requests":
      return "Demasiados intentos. Espera unos minutos y vuelve a intentar.";
    case "auth/network-request-failed":
      return "Sin conexión. Revisa la red e intenta de nuevo.";
    case "auth/operation-not-allowed":
      return "El cambio de correo no está habilitado en el sistema. Avisa al administrador.";
    case "auth/invalid-verification-code":
    case "auth/missing-code":
    case "esdomed/requiere-codigo":
      return mensajeError2FA(err);
    default:
      return "No se pudo enviar el enlace de verificación. Intenta de nuevo.";
  }
}

/**
 * Correo personal: la persona escribe su correo real y Firebase le manda un
 * enlace (verifyBeforeUpdateEmail). Solo al abrirlo cambia el correo de inicio
 * de sesión, ya verificado. El usuario (alias) sigue sirviendo para entrar.
 */
export function SeccionCorreo() {
  const { user, profile } = useAuth();
  const [correo, setCorreo] = useState("");
  const [contrasena, setContrasena] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState("");
  const [pendiente, setPendiente] = useState<string | null>(null);
  const [codigo, setCodigo] = useState("");
  const con2FA = tiene2FA(user);

  const actual = user?.email ?? profile?.email ?? "";

  // Enlace ya enviado en este equipo y aún no confirmado.
  useEffect(() => {
    if (!user) return;
    try {
      const guardado = localStorage.getItem(clavePendiente(user.uid));
      if (guardado && normalizarCorreo(guardado) !== normalizarCorreo(user.email ?? "")) {
        // Lectura post-montaje de localStorage (no existe en SSR).
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setPendiente(guardado);
      } else if (guardado) {
        localStorage.removeItem(clavePendiente(user.uid));
      }
    } catch { /* noop */ }
  }, [user]);

  if (!user || !profile) return null;

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    const nuevo = normalizarCorreo(correo);
    const invalido = validarCorreoPersonal(nuevo, actual);
    if (invalido) { setError(invalido); return; }
    if (!user.email) { setError("No se pudo validar tu sesión. Vuelve a iniciar sesión."); return; }
    if (con2FA && !codigoCompleto(codigo)) { setError("Escribe el código de 6 dígitos de tu app de autenticación."); return; }

    setEnviando(true);
    try {
      // ¿Lo usa otra cuenta? (Firebase no lo dice al enviar el enlace.)
      const res = await fetch("/api/cuenta/correo-disponible", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
        body: JSON.stringify({ correo: nuevo }),
      });
      const disp = (await res.json().catch(() => ({}))) as { disponible?: boolean; error?: string };
      if (!disp.disponible) { setError(disp.error ?? "No se pudo revisar el correo. Intenta de nuevo."); return; }

      // Cambiar el correo exige un inicio de sesión reciente: se pide siempre
      // la contraseña (y el código, con 2FA) para no fallar con
      // auth/requires-recent-login.
      await reautenticar(auth, user, contrasena, con2FA ? codigo : undefined);

      auth.languageCode = "es";
      try {
        await verifyBeforeUpdateEmail(user, nuevo, { url: `${window.location.origin}/login` });
      } catch (err) {
        // Dominio no autorizado como continueUrl: se manda sin la vuelta al login.
        const code = (err as { code?: string } | null)?.code;
        if (code !== "auth/unauthorized-continue-uri" && code !== "auth/invalid-continue-uri") throw err;
        await verifyBeforeUpdateEmail(user, nuevo);
      }
      try { localStorage.setItem(clavePendiente(user.uid), nuevo); } catch { /* noop */ }
      setPendiente(nuevo);
      setCorreo("");
      setContrasena("");
      setCodigo("");
    } catch (err) {
      setError(mensajeError(err));
    } finally {
      setEnviando(false);
    }
  };

  const interno = esCorreoInterno(actual);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-800 dark:bg-slate-800/40">
        <Mail size={18} className="mt-0.5 flex-shrink-0 text-blue-600 dark:text-cyan-300" />
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Correo de inicio de sesión</p>
          <p className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">{actual || "—"}</p>
          {interno && (
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Es un correo interno del sistema: no recibe mensajes. Agrega tu correo personal para poder recibir avisos de tu cuenta.
            </p>
          )}
        </div>
      </div>

      {pendiente && (
        <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          <MailCheck size={18} className="mt-0.5 flex-shrink-0" />
          <div>
            <p>
              Te enviamos un enlace a <strong className="font-semibold">{pendiente}</strong>. Ábrelo para confirmar: hasta entonces tu correo sigue siendo el actual.
            </p>
            <p className="mt-1 text-xs">
              Si no lo ves, revisa la carpeta de spam. Al confirmarlo, el sistema te pedirá iniciar sesión otra vez.
            </p>
          </div>
        </div>
      )}

      <form onSubmit={enviar} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="correo-nuevo" className="block text-xs font-medium text-slate-500 mb-1.5">
              {interno ? "Tu correo personal" : "Nuevo correo"}
            </label>
            <input id="correo-nuevo" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)}
              required autoComplete="email" autoCapitalize="none" spellCheck={false}
              placeholder="nombre@ejemplo.com" className={INPUT} />
          </div>
          <div>
            <label htmlFor="correo-contrasena" className="block text-xs font-medium text-slate-500 mb-1.5">Tu contraseña actual</label>
            <input id="correo-contrasena" type="password" value={contrasena} onChange={(e) => setContrasena(e.target.value)}
              required autoComplete="current-password" className={INPUT} />
          </div>
        </div>
        {con2FA && (
          <div className="sm:w-1/2 sm:pr-2">
            <CampoCodigo id="correo-codigo" valor={codigo} onChange={setCodigo} etiqueta="Código de tu app de autenticación" />
          </div>
        )}
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {profile.username
            ? <>Después podrás entrar con tu usuario <strong className="font-mono font-semibold">@{profile.username}</strong>, como siempre, o con el correo nuevo.</>
            : <>Al confirmarlo, entrarás al sistema con el correo nuevo.</>}
        </p>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{error}</p>
        )}
        <button type="submit" disabled={enviando}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-50 transition-colors">
          {enviando ? "Enviando..." : "Enviar enlace de verificación"}
        </button>
      </form>
    </div>
  );
}
