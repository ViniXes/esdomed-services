// Verificación en 2 pasos (2FA) con TOTP de Firebase Identity Platform.
//
// Fase 1: es OPCIONAL. Cada persona la activa en Mi perfil con una app
// de autenticación (Google Authenticator, Microsoft Authenticator, Authy…) y
// desde entonces el login pide, además de la contraseña, el código de 6 dígitos.
// El admin puede reiniciarla desde Usuarios (celular perdido o cambiado).
//
// Quedan FUERA: sesiones anónimas (formulario público de transporte), cuentas
// compartidas (`generico`, estaciones de Consulta Externa, enfermería por
// servicio) y las cuentas de pantalla / speaker de Consulta Externa, porque
// nadie en particular tiene "su" celular para esas cuentas.
//
// Obligatoriedad (fases siguientes): `ROLES_QUE_EXIGEN_2FA`. Mientras esté
// vacía nadie queda obligado; al agregar un rol, `SegundoFactorGate` manda a
// Mi perfil a quien tenga ese rol y aún no la haya activado.

import {
  EmailAuthProvider,
  TotpMultiFactorGenerator,
  getMultiFactorResolver,
  multiFactor,
  reauthenticateWithCredential,
  type Auth,
  type MultiFactorError,
  type MultiFactorResolver,
  type TotpSecret,
  type User,
  type UserCredential,
} from "firebase/auth";
import type { UserProfile, UserRole } from "@/types";
import { RUTA_MI_PERFIL, puedeTenerPerfil } from "@/lib/cuenta";

/** Nombre con el que aparece la cuenta en la app de autenticación. */
export const EMISOR_TOTP = "ESDOMED HNES";

/** Donde cada persona activa o quita su verificación en 2 pasos (sección de Mi perfil). */
export const RUTA_SEGURIDAD = `${RUTA_MI_PERFIL}#seguridad`;
/** A donde manda el gate a quien está obligado y aún no la activa. */
export const RUTA_2FA_OBLIGATORIA = `${RUTA_MI_PERFIL}?2fa=obligatoria#seguridad`;

/**
 * Roles que deberán tener la verificación en 2 pasos activa para usar el
 * sistema. VACÍA en la fase 1: nadie queda obligado todavía. Para exigirla a un
 * rol, se agrega aquí (p. ej. "admin") y se publica; las cuentas exentas
 * (`puedeUsar2FA() === false`) nunca se obligan aunque su rol esté en la lista.
 */
export const ROLES_QUE_EXIGEN_2FA: readonly UserRole[] = [];

/**
 * La cuenta es de una persona (no compartida ni de pantalla) y puede activar
 * 2FA: las mismas que tienen Mi perfil.
 */
export function puedeUsar2FA(profile: Pick<UserProfile, "role" | "generico"> | null | undefined): boolean {
  return puedeTenerPerfil(profile);
}

/** Para esta cuenta la verificación en 2 pasos es obligatoria (según la lista). */
export function exige2FA(
  profile: Pick<UserProfile, "role" | "generico"> | null | undefined,
  roles: readonly UserRole[] = ROLES_QUE_EXIGEN_2FA,
): boolean {
  return puedeUsar2FA(profile) && roles.includes(profile!.role);
}

/** Factores TOTP que tiene enrolados el usuario de la sesión. */
export function factoresTotp(user: User | null | undefined) {
  if (!user) return [];
  return multiFactor(user).enrolledFactors.filter((f) => f.factorId === TotpMultiFactorGenerator.FACTOR_ID);
}

export function tiene2FA(user: User | null | undefined): boolean {
  return factoresTotp(user).length > 0;
}

/** Deja solo dígitos (los apps muestran "123 456"). */
export function limpiarCodigo(valor: string): string {
  return valor.replace(/\D/g, "").slice(0, 6);
}

export function codigoCompleto(valor: string): boolean {
  return /^\d{6}$/.test(valor);
}

/**
 * Si el error es "falta el segundo paso", devuelve el resolver con el que se
 * completa el login; si no, null.
 */
export function resolverSegundoPaso(auth: Auth, err: unknown): MultiFactorResolver | null {
  const code = (err as { code?: string } | null)?.code;
  if (code !== "auth/multi-factor-auth-required") return null;
  return getMultiFactorResolver(auth, err as MultiFactorError);
}

/** El resolver trae un factor TOTP (el único que ofrece esta app). */
export function pistaTotp(resolver: MultiFactorResolver) {
  return resolver.hints.find((h) => h.factorId === TotpMultiFactorGenerator.FACTOR_ID) ?? null;
}

/** Completa el login (o la reautenticación) con el código de 6 dígitos. */
export async function completarSegundoPaso(resolver: MultiFactorResolver, codigo: string): Promise<UserCredential> {
  const pista = pistaTotp(resolver);
  if (!pista) {
    const e = new Error("La cuenta no tiene un método de verificación compatible.") as Error & { code: string };
    e.code = "esdomed/sin-totp";
    throw e;
  }
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(pista.uid, codigo);
  return resolver.resolveSignIn(assertion);
}

/**
 * Reautentica con la contraseña (y el código, si la cuenta ya tiene 2FA).
 * Firebase exige un inicio de sesión reciente para enrolar, quitar el factor o
 * cambiar la contraseña; pedirlos siempre evita el error `requires-recent-login`.
 *
 * Si la cuenta tiene 2FA y no se pasó código, lanza `esdomed/requiere-codigo`.
 */
export async function reautenticar(auth: Auth, user: User, contrasena: string, codigo?: string): Promise<void> {
  if (!user.email) {
    const e = new Error("No se pudo validar tu sesión.") as Error & { code: string };
    e.code = "esdomed/sin-correo";
    throw e;
  }
  const credencial = EmailAuthProvider.credential(user.email, contrasena);
  try {
    await reauthenticateWithCredential(user, credencial);
  } catch (err) {
    const resolver = resolverSegundoPaso(auth, err);
    if (!resolver) throw err;
    if (!codigo) {
      const e = new Error("Escribe el código de tu app de autenticación.") as Error & { code: string };
      e.code = "esdomed/requiere-codigo";
      throw e;
    }
    await completarSegundoPaso(resolver, codigo);
  }
}

/** Primer paso de la activación: genera la clave secreta (requiere sesión reciente). */
export async function generarSecreto(user: User): Promise<TotpSecret> {
  const sesion = await multiFactor(user).getSession();
  return TotpMultiFactorGenerator.generateSecret(sesion);
}

/** Texto de la cuenta en la app de autenticación: el usuario si lo tiene, si no el correo. */
export function nombreCuentaTotp(profile: Pick<UserProfile, "username" | "email"> | null | undefined, user: User): string {
  return profile?.username || user.email || profile?.email || "cuenta";
}

/** URL otpauth:// para el código QR. */
export function urlQr(secreto: TotpSecret, cuenta: string): string {
  return secreto.generateQrCodeUrl(cuenta, EMISOR_TOTP);
}

/** Clave en grupos de 4 para escribirla a mano sin equivocarse. */
export function claveEnGrupos(clave: string): string {
  return clave.replace(/\s+/g, "").match(/.{1,4}/g)?.join(" ") ?? clave;
}

/** Segundo paso de la activación: verifica el primer código y enrola. */
export async function enrolarTotp(user: User, secreto: TotpSecret, codigo: string, nombre = "App de autenticación"): Promise<void> {
  const assertion = TotpMultiFactorGenerator.assertionForEnrollment(secreto, codigo);
  await multiFactor(user).enroll(assertion, nombre);
}

/** Quita todos los factores TOTP de la cuenta (requiere sesión reciente). */
export async function quitarTotp(user: User): Promise<void> {
  for (const f of factoresTotp(user)) {
    await multiFactor(user).unenroll(f);
  }
}

/** Mensaje claro para los errores de la verificación en 2 pasos. */
export function mensajeError2FA(err: unknown): string {
  const code = (err as { code?: string } | null)?.code ?? "";
  switch (code) {
    case "auth/invalid-verification-code":
    case "auth/missing-code":
    case "auth/invalid-totp-code": // por si alguna versión lo reporta así
      return "El código no es correcto. Escribe el que muestra ahora tu app (cambia cada 30 segundos). Si sigue fallando, revisa que la hora de tu celular esté en automático.";
    case "auth/totp-challenge-timeout":
    case "auth/code-expired":
    case "auth/multi-factor-info-not-found":
    case "auth/missing-multi-factor-session":
    case "auth/invalid-multi-factor-session":
      return "El tiempo para escribir el código se terminó. Vuelve a empezar.";
    case "auth/unverified-email":
      return "Pide al administrador que habilite tu cuenta para la verificación en 2 pasos.";
    case "auth/operation-not-allowed":
    case "auth/admin-restricted-operation":
      return "La verificación en 2 pasos aún no está habilitada en el sistema. Avisa al administrador.";
    case "auth/requires-recent-login":
    case "auth/user-token-expired":
      return "Por seguridad, vuelve a escribir tu contraseña e intenta de nuevo.";
    case "auth/wrong-password":
    case "auth/invalid-credential":
    case "auth/invalid-login-credentials":
      return "La contraseña no es correcta.";
    case "auth/too-many-requests":
      return "Demasiados intentos. Espera unos minutos y vuelve a intentar.";
    case "auth/network-request-failed":
      return "Sin conexión. Revisa la red e intenta de nuevo.";
    case "auth/maximum-second-factor-count-exceeded":
    case "auth/second-factor-already-in-use":
      return "Tu cuenta ya tiene la verificación en 2 pasos activa.";
    case "esdomed/requiere-codigo":
    case "esdomed/sin-totp":
    case "esdomed/sin-correo":
      return (err as Error).message;
    default:
      return "No se pudo completar la verificación. Intenta de nuevo.";
  }
}
