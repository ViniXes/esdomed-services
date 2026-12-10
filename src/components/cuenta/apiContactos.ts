import type { User } from "firebase/auth";
import type { CampoContacto, ContactoEmergencia, DatosContacto } from "@/lib/contactosEmergencia";

const RUTA = "/api/cuenta/contactos-emergencia";

export class ErrorContactos extends Error {
  constructor(mensaje: string, readonly campo?: CampoContacto) { super(mensaje); }
}

async function pedir(user: User, consulta = "", init: RequestInit = {}): Promise<ContactoEmergencia[]> {
  let res: Response;
  try {
    res = await fetch(`${RUTA}${consulta}`, {
      ...init,
      headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${await user.getIdToken()}` },
    });
  } catch {
    throw new ErrorContactos("Sin conexión. Revisa la red e intenta de nuevo.");
  }
  const datos = (await res.json().catch(() => ({}))) as { contactos?: ContactoEmergencia[]; error?: string; campo?: CampoContacto };
  if (!res.ok || !datos.contactos) throw new ErrorContactos(datos.error ?? "No se pudo completar. Intenta de nuevo.", datos.campo);
  return datos.contactos;
}

/** Los propios o, con `uid`, los de otra persona (solo el admin). Todas devuelven la lista al día. */
export const leerContactos = (user: User, uid?: string) => pedir(user, uid ? `?uid=${encodeURIComponent(uid)}` : "");
export const guardarContacto = (user: User, contacto: DatosContacto & { id?: string }) =>
  pedir(user, "", { method: "POST", body: JSON.stringify({ contacto }) });
export const quitarContacto = (user: User, id: string) => pedir(user, `?id=${encodeURIComponent(id)}`, { method: "DELETE" });
