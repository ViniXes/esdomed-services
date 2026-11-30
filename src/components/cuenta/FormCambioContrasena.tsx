"use client";

import { useState, type FormEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { CampoCodigo } from "@/components/cuenta/CampoCodigo";
import { codigoCompleto, mensajeError2FA, tiene2FA } from "@/lib/segundoFactor";

const INPUT =
  "w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600";

/**
 * Cambio de contraseña de la sesión actual. Lo usan el modal del menú lateral
 * (cuentas compartidas, que no tienen Mi perfil) y la sección de Mi perfil.
 */
export function FormCambioContrasena({ onCancel }: { onCancel?: () => void }) {
  const { user, changePassword } = useAuth();
  // Con la verificación en 2 pasos activa, Firebase pide también el código
  // para reautenticar antes de cambiar la contraseña.
  const con2FA = tiene2FA(user);
  const [codigo, setCodigo] = useState("");
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [error, setError] = useState("");
  const [guardando, setGuardando] = useState(false);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setMensaje("");
    if (nueva.length < 6) { setError("La nueva contraseña debe tener al menos 6 caracteres."); return; }
    if (nueva !== confirmar) { setError("La confirmación no coincide."); return; }
    if (nueva === actual) { setError("La nueva contraseña debe ser distinta de la actual."); return; }
    if (con2FA && !codigoCompleto(codigo)) { setError("Escribe el código de 6 dígitos de tu app de autenticación."); return; }

    setGuardando(true);
    try {
      await changePassword(actual, nueva, con2FA ? codigo : undefined);
      setMensaje("Contraseña actualizada correctamente.");
      setActual("");
      setNueva("");
      setConfirmar("");
      setCodigo("");
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/invalid-login-credentials") {
        setError("La contraseña actual no es correcta.");
      } else if (code === "auth/weak-password") {
        setError("La nueva contraseña debe tener al menos 6 caracteres.");
      } else if (code === "auth/too-many-requests") {
        setError("Demasiados intentos. Espera unos minutos y vuelve a intentar.");
      } else if (code?.startsWith("esdomed/") || code === "auth/invalid-verification-code" || code === "auth/missing-code") {
        setError(mensajeError2FA(err));
      } else {
        setError("No se pudo cambiar la contraseña. Intenta de nuevo.");
      }
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={enviar} className="space-y-4">
      <div>
        <label htmlFor="pw-actual" className="block text-xs font-medium text-slate-500 mb-1.5">Contraseña actual</label>
        <input id="pw-actual" type="password" value={actual} onChange={(e) => setActual(e.target.value)}
          required autoComplete="current-password" className={INPUT} />
      </div>
      <div>
        <label htmlFor="pw-nueva" className="block text-xs font-medium text-slate-500 mb-1.5">Nueva contraseña</label>
        <input id="pw-nueva" type="password" value={nueva} onChange={(e) => setNueva(e.target.value)}
          required minLength={6} autoComplete="new-password" className={INPUT} />
      </div>
      <div>
        <label htmlFor="pw-confirmar" className="block text-xs font-medium text-slate-500 mb-1.5">Confirmar nueva contraseña</label>
        <input id="pw-confirmar" type="password" value={confirmar} onChange={(e) => setConfirmar(e.target.value)}
          required minLength={6} autoComplete="new-password" className={INPUT} />
      </div>
      {con2FA && (
        <CampoCodigo id="pw-codigo" valor={codigo} onChange={setCodigo} etiqueta="Código de tu app de autenticación" />
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{error}</p>
      )}
      {mensaje && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950 border border-emerald-200 dark:border-emerald-900 rounded-lg px-3 py-2">{mensaje}</p>
      )}

      <div className="flex gap-2 pt-1">
        {onCancel && (
          <button type="button" onClick={onCancel}
            className="flex-1 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors">
            {mensaje ? "Cerrar" : "Cancelar"}
          </button>
        )}
        <button type="submit" disabled={guardando}
          className={`${onCancel ? "flex-1" : "px-5"} py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-50 transition-colors`}>
          {guardando ? "Guardando..." : "Cambiar contraseña"}
        </button>
      </div>
    </form>
  );
}
