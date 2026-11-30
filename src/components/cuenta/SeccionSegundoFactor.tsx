"use client";

import { useState, type FormEvent } from "react";
import QRCode from "qrcode";
import type { TotpSecret } from "firebase/auth";
import { Copy, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { auth } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { CampoCodigo } from "@/components/cuenta/CampoCodigo";
import {
  EMISOR_TOTP,
  claveEnGrupos,
  codigoCompleto,
  enrolarTotp,
  factoresTotp,
  generarSecreto,
  mensajeError2FA,
  nombreCuentaTotp,
  quitarTotp,
  reautenticar,
  urlQr,
} from "@/lib/segundoFactor";

const INPUT =
  "w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600";
const BTN_PRIMARIO =
  "px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-600 rounded-lg disabled:opacity-50 transition-colors";
const BTN_SECUNDARIO =
  "px-4 py-2.5 text-sm font-medium rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 transition-colors";

type Paso =
  | { tipo: "reposo" }
  | { tipo: "activar-clave" }
  | { tipo: "activar-qr"; secreto: TotpSecret; qr: string; clave: string }
  | { tipo: "desactivar" };

function fechaCorta(iso: string | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("es-SV", { day: "2-digit", month: "short", year: "numeric" });
}

/**
 * Verificación en 2 pasos (TOTP) dentro de Mi perfil: activarla con una app de
 * autenticación (código QR o clave escrita a mano) o quitarla. Pide siempre la
 * contraseña (y el código, para quitarla) porque Firebase exige un inicio de
 * sesión reciente para estos cambios.
 */
export function SeccionSegundoFactor({ obligatoria = false }: { obligatoria?: boolean }) {
  const { user, profile } = useAuth();
  const [paso, setPaso] = useState<Paso>({ tipo: "reposo" });
  const [contrasena, setContrasena] = useState("");
  const [codigo, setCodigo] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");
  const [copiada, setCopiada] = useState(false);
  // enrolledFactors no es reactivo: se vuelve a leer tras cada cambio.
  const [, setVersion] = useState(0);

  if (!user || !profile) return null;
  const factores = factoresTotp(user);
  const activa = factores.length > 0;

  const reiniciar = (p: Paso = { tipo: "reposo" }) => {
    setPaso(p);
    setContrasena("");
    setCodigo("");
    setError("");
    setCopiada(false);
  };

  // Paso 1 de la activación: contraseña → clave secreta y QR.
  const empezarActivacion = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setTrabajando(true);
    try {
      await reautenticar(auth, user, contrasena);
      const secreto = await generarSecreto(user);
      const qr = await QRCode.toDataURL(urlQr(secreto, nombreCuentaTotp(profile, user)), { margin: 1, width: 220, errorCorrectionLevel: "M" });
      setContrasena("");
      setPaso({ tipo: "activar-qr", secreto, qr, clave: secreto.secretKey });
    } catch (err) {
      setError(mensajeError2FA(err));
    } finally {
      setTrabajando(false);
    }
  };

  // Paso 2: el primer código confirma que la app quedó bien y enrola.
  const confirmarActivacion = async (e: FormEvent) => {
    e.preventDefault();
    if (paso.tipo !== "activar-qr") return;
    if (!codigoCompleto(codigo)) { setError("Escribe el código de 6 dígitos que muestra la app."); return; }
    setError("");
    setTrabajando(true);
    try {
      await enrolarTotp(user, paso.secreto, codigo);
      reiniciar();
      setVersion((v) => v + 1);
      setMensaje("Listo: desde ahora, al iniciar sesión te pediremos el código de tu app.");
    } catch (err) {
      setError(mensajeError2FA(err));
    } finally {
      setTrabajando(false);
    }
  };

  const desactivar = async (e: FormEvent) => {
    e.preventDefault();
    if (!codigoCompleto(codigo)) { setError("Escribe el código de 6 dígitos de tu app."); return; }
    setError("");
    setTrabajando(true);
    try {
      await reautenticar(auth, user, contrasena, codigo);
      await quitarTotp(user);
      reiniciar();
      setVersion((v) => v + 1);
      setMensaje("La verificación en 2 pasos quedó desactivada. Ya puedes borrar la cuenta de tu app de autenticación.");
    } catch (err) {
      setError(mensajeError2FA(err));
    } finally {
      setTrabajando(false);
    }
  };

  const copiarClave = async (clave: string) => {
    try {
      await navigator.clipboard.writeText(clave);
      setCopiada(true);
    } catch { /* sin portapapeles: la clave está a la vista */ }
  };

  const avisoError = error && (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{error}</p>
  );

  return (
    <div className="space-y-4">
      {obligatoria && !activa && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
          Para tu tipo de cuenta, la verificación en 2 pasos es obligatoria. Actívala para seguir usando el sistema.
        </p>
      )}

      {/* Estado */}
      <div className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${
        activa
          ? "border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40"
          : "border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/40"
      }`}>
        {activa
          ? <ShieldCheck size={18} className="mt-0.5 flex-shrink-0 text-emerald-600 dark:text-emerald-400" />
          : <ShieldOff size={18} className="mt-0.5 flex-shrink-0 text-slate-400" />}
        <div className="min-w-0 text-sm">
          <p className={`font-semibold ${activa ? "text-emerald-800 dark:text-emerald-200" : "text-slate-700 dark:text-slate-200"}`}>
            {activa ? "Activa" : "Inactiva"}
          </p>
          <p className="mt-0.5 text-slate-600 dark:text-slate-400">
            {activa
              ? `Al iniciar sesión te pedimos el código de tu app de autenticación${fechaCorta(factores[0]?.enrollmentTime) ? ` (activada el ${fechaCorta(factores[0]?.enrollmentTime)})` : ""}.`
              : "Hoy entras solo con tu contraseña. Con la verificación en 2 pasos, además te pediremos un código de tu celular: si alguien conoce tu contraseña, no podrá entrar."}
          </p>
        </div>
      </div>

      {mensaje && paso.tipo === "reposo" && (
        <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{mensaje}</p>
      )}

      {/* Botón inicial */}
      {paso.tipo === "reposo" && (
        activa ? (
          <button type="button" className={BTN_SECUNDARIO} onClick={() => { setMensaje(""); reiniciar({ tipo: "desactivar" }); }}>
            Desactivar
          </button>
        ) : (
          <button type="button" className={BTN_PRIMARIO} onClick={() => { setMensaje(""); reiniciar({ tipo: "activar-clave" }); }}>
            Activar verificación en 2 pasos
          </button>
        )
      )}

      {/* Activar · 1: contraseña */}
      {paso.tipo === "activar-clave" && (
        <form onSubmit={empezarActivacion} className="space-y-4">
          <div className="flex items-start gap-3 text-sm text-slate-600 dark:text-slate-300">
            <Smartphone size={18} className="mt-0.5 flex-shrink-0 text-blue-600 dark:text-cyan-300" />
            <p>
              Necesitas una app de autenticación en tu celular, por ejemplo <strong className="font-semibold">Google Authenticator</strong> o <strong className="font-semibold">Microsoft Authenticator</strong> (gratis en la tienda de apps). Para empezar, confirma tu contraseña.
            </p>
          </div>
          <div className="max-w-sm">
            <label htmlFor="mfa-contrasena" className="block text-xs font-medium text-slate-500 mb-1.5">Tu contraseña actual</label>
            <input id="mfa-contrasena" type="password" value={contrasena} onChange={(e) => setContrasena(e.target.value)}
              required autoComplete="current-password" autoFocus className={INPUT} />
          </div>
          {avisoError}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={trabajando} className={BTN_PRIMARIO}>{trabajando ? "Preparando..." : "Continuar"}</button>
            <button type="button" disabled={trabajando} onClick={() => reiniciar()} className={BTN_SECUNDARIO}>Cancelar</button>
          </div>
        </form>
      )}

      {/* Activar · 2: QR o clave + primer código */}
      {paso.tipo === "activar-qr" && (
        <form onSubmit={confirmarActivacion} className="space-y-5">
          <ol className="space-y-4 text-sm text-slate-700 dark:text-slate-300">
            <li>
              <p><span className="font-semibold">1.</span> En la app, toca <em>Agregar cuenta</em> y escanea este código:</p>
              <div className="mt-3 flex flex-col gap-4 sm:flex-row sm:items-center">
                {/* El QR va siempre sobre blanco para que lo lea la cámara, también en modo oscuro. */}
                {/* eslint-disable-next-line @next/next/no-img-element -- imagen generada en el navegador (data URL) */}
                <img src={paso.qr} alt="Código QR para la app de autenticación" width={176} height={176}
                  className="h-44 w-44 rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-700" />
                <div className="min-w-0 space-y-1.5">
                  <p className="text-xs text-slate-500 dark:text-slate-400">¿No puedes escanearlo? Escribe esta clave en la app (tipo: basada en tiempo):</p>
                  <p className="break-all font-mono text-sm font-semibold tracking-wide text-slate-900 dark:text-slate-100">{claveEnGrupos(paso.clave)}</p>
                  <button type="button" onClick={() => void copiarClave(paso.clave)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-700 hover:underline dark:text-cyan-300">
                    <Copy size={13} /> {copiada ? "Copiada" : "Copiar clave"}
                  </button>
                  <p className="text-xs text-slate-500 dark:text-slate-400">En la app aparecerá como “{EMISOR_TOTP}”.</p>
                </div>
              </div>
            </li>
            <li>
              <p><span className="font-semibold">2.</span> Escribe el código de 6 dígitos que muestra la app:</p>
              <div className="mt-2 max-w-[14rem]">
                <CampoCodigo id="mfa-codigo-activar" valor={codigo} onChange={setCodigo} etiqueta="Código" autoFocus grande />
              </div>
            </li>
          </ol>
          {avisoError}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={trabajando || !codigoCompleto(codigo)} className={BTN_PRIMARIO}>{trabajando ? "Verificando..." : "Activar"}</button>
            <button type="button" disabled={trabajando} onClick={() => reiniciar()} className={BTN_SECUNDARIO}>Cancelar</button>
          </div>
        </form>
      )}

      {/* Desactivar */}
      {paso.tipo === "desactivar" && (
        <form onSubmit={desactivar} className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Para quitarla, confirma tu contraseña y un código de tu app. Si perdiste el celular, pide al administrador que la reinicie.
          </p>
          <div className="grid max-w-xl gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="mfa-contrasena-quitar" className="block text-xs font-medium text-slate-500 mb-1.5">Tu contraseña actual</label>
              <input id="mfa-contrasena-quitar" type="password" value={contrasena} onChange={(e) => setContrasena(e.target.value)}
                required autoComplete="current-password" autoFocus className={INPUT} />
            </div>
            <CampoCodigo id="mfa-codigo-quitar" valor={codigo} onChange={setCodigo} etiqueta="Código de tu app" />
          </div>
          {avisoError}
          <div className="flex flex-wrap gap-2">
            <button type="submit" disabled={trabajando}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-red-600 hover:bg-red-500 rounded-lg disabled:opacity-50 transition-colors">
              {trabajando ? "Quitando..." : "Desactivar"}
            </button>
            <button type="button" disabled={trabajando} onClick={() => reiniciar()} className={BTN_SECUNDARIO}>Cancelar</button>
          </div>
        </form>
      )}
    </div>
  );
}
