"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Phone } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { leerContactos } from "@/components/cuenta/apiContactos";
import { enlaceLlamada, type ContactoEmergencia } from "@/lib/contactosEmergencia";
import { RUTA_MI_PERFIL } from "@/lib/cuenta";

/** Contactos de emergencia en la ficha del empleado: solo lectura, cada quien los escribe en Mi perfil. */
export function ContactosEmergenciaFicha({ uid }: { uid: string }) {
  const { user } = useAuth();
  const [lista, setLista] = useState<ContactoEmergencia[] | null>(null);
  const [error, setError] = useState(false);
  const esPropia = user?.uid === uid;

  useEffect(() => {
    if (!user) return;
    let cancelado = false;
    leerContactos(user, uid)
      .then((l) => { if (!cancelado) setLista(l); })
      .catch(() => { if (!cancelado) setError(true); });
    return () => { cancelado = true; };
  }, [user, uid]);

  return (
    <section aria-labelledby="contactos-emergencia-titulo" className="mt-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="contactos-emergencia-titulo" className="font-heading text-sm font-bold text-slate-900 dark:text-slate-100">Contactos de emergencia</h2>
        {esPropia && (
          <Link prefetch={false} href={`${RUTA_MI_PERFIL}#contactos`} className="text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline">
            Editar en Mi perfil
          </Link>
        )}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-rose-600 dark:text-rose-400">No se pudieron leer los contactos. Recarga la página.</p>
      ) : !lista ? (
        <p className="mt-2 text-sm text-slate-500">Cargando…</p>
      ) : lista.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">
          {esPropia ? "Aún no has registrado ninguno." : "Esta persona aún no ha registrado ninguno."}
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
          {lista.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 last:pb-0">
              <div className="min-w-0">
                <p className="break-words text-sm font-medium text-slate-800 dark:text-slate-200">{c.nombre}</p>
                <p className="text-xs text-slate-500">{c.parentesco}</p>
              </div>
              <a href={enlaceLlamada(c.telefono)} className="inline-flex items-center gap-1.5 text-sm font-semibold tabular-nums text-blue-700 dark:text-cyan-300 hover:underline">
                <Phone size={14} />
                {c.telefono}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
