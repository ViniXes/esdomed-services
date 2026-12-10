"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ErrorContactos, guardarContacto, leerContactos, quitarContacto } from "@/components/cuenta/apiContactos";
import {
  MAX_CONTACTOS_EMERGENCIA, MAX_NOMBRE_CONTACTO, contactoVacio, validarContacto,
  type CampoContacto, type ContactoEmergencia, type DatosContacto,
} from "@/lib/contactosEmergencia";
import { PARENTESCOS } from "@/lib/parentescos";
import { normalizarTelefono } from "@/lib/telefono";

const INPUT =
  "w-full bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-600 aria-[invalid=true]:border-red-400 dark:aria-[invalid=true]:border-red-700";
const ETIQUETA = "block text-xs font-medium text-slate-500 mb-1.5";
const SECUNDARIO =
  "rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors";
const ICONO =
  "flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-200/70 disabled:opacity-50 dark:text-slate-400 dark:hover:bg-slate-700 transition-colors";

const mensajeDe = (err: unknown) => (err instanceof ErrorContactos ? err.message : "No se pudo completar. Intenta de nuevo.");

function Formulario({ inicial, enfocar, onGuardar, onCancelar }: {
  inicial: DatosContacto;
  enfocar: boolean;
  onGuardar: (datos: DatosContacto) => Promise<void>;
  onCancelar?: () => void;
}) {
  const [v, setV] = useState(inicial);
  const [error, setError] = useState<{ texto: string; campo?: CampoContacto } | null>(null);
  const [guardando, setGuardando] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const cambiar = (c: Partial<DatosContacto>) => { setV((a) => ({ ...a, ...c })); setError(null); };
  const fallar = (texto: string, campo?: CampoContacto) => {
    setError({ texto, campo });
    if (campo) (formRef.current?.elements.namedItem(campo) as HTMLElement | null)?.focus();
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const revisado = validarContacto(v);
    if (!revisado.ok) { fallar(revisado.error, revisado.campo); return; }
    setGuardando(true);
    try {
      // Al guardarse, la sección cierra este formulario.
      await onGuardar(revisado.datos);
    } catch (err) {
      setGuardando(false);
      fallar(mensajeDe(err), err instanceof ErrorContactos ? err.campo : undefined);
    }
  };

  const invalido = (campo: CampoContacto) => ({
    "aria-invalid": error?.campo === campo || undefined,
    "aria-describedby": error?.campo === campo ? "contacto-error" : undefined,
  });

  return (
    <form ref={formRef} onSubmit={enviar} noValidate className="space-y-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor="contacto-nombre" className={ETIQUETA}>Nombre del familiar</label>
          <input id="contacto-nombre" name="nombre" value={v.nombre} autoFocus={enfocar} autoComplete="off" maxLength={MAX_NOMBRE_CONTACTO}
            onChange={(e) => cambiar({ nombre: e.target.value })} className={INPUT} {...invalido("nombre")} />
        </div>
        <div>
          <label htmlFor="contacto-parentesco" className={ETIQUETA}>Parentesco</label>
          <select id="contacto-parentesco" name="parentesco" value={v.parentesco}
            onChange={(e) => cambiar({ parentesco: e.target.value })} className={INPUT} {...invalido("parentesco")}>
            <option value="">Elige el parentesco</option>
            {PARENTESCOS.map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="contacto-telefono" className={ETIQUETA}>Número de contacto</label>
          <input id="contacto-telefono" name="telefono" type="tel" inputMode="tel" autoComplete="off" maxLength={20} placeholder="0000-0000"
            value={v.telefono} onChange={(e) => cambiar({ telefono: e.target.value })}
            onBlur={() => { const n = normalizarTelefono(v.telefono); if (n && n !== v.telefono) setV((a) => ({ ...a, telefono: n })); }}
            className={`${INPUT} tabular-nums`} {...invalido("telefono")} />
        </div>
      </div>
      {error && (
        <p id="contacto-error" role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{error.texto}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={guardando}
          className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-600 disabled:opacity-50 transition-colors">
          {guardando ? "Guardando..." : "Guardar contacto"}
        </button>
        {onCancelar && <button type="button" onClick={onCancelar} disabled={guardando} className={SECUNDARIO}>Cancelar</button>}
      </div>
    </form>
  );
}

/** Contactos de emergencia propios: agregar, corregir y quitar. Cada cambio se guarda al momento. */
export function SeccionContactosEmergencia() {
  const { user } = useAuth();
  const [lista, setLista] = useState<ContactoEmergencia[] | null>(null);
  const [intento, setIntento] = useState(0);
  // "nuevo" o el id del que se corrige.
  const [abierto, setAbierto] = useState<string | null>(null);
  const [quitando, setQuitando] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [mensaje, setMensaje] = useState("");

  useEffect(() => {
    if (!user) return;
    let cancelado = false;
    leerContactos(user)
      .then((l) => { if (!cancelado) setLista(l); })
      .catch((err) => { if (!cancelado) setError(mensajeDe(err)); });
    return () => { cancelado = true; };
  }, [user, intento]);

  if (!user) return null;

  // Un formulario a la vez: abrir otro borraría lo que se está escribiendo.
  const ocupado = abierto !== null || quitando !== null;

  const abrir = (cual: string | null) => { setAbierto(cual); setError(""); setMensaje(""); };

  const guardar = async (datos: DatosContacto, id?: string) => {
    setLista(await guardarContacto(user, { ...datos, ...(id ? { id } : {}) }));
    abrir(null);
    setMensaje(id ? "Contacto actualizado." : "Contacto agregado.");
  };

  const quitar = async (c: ContactoEmergencia) => {
    if (!confirm(`¿Quitar a ${c.nombre} de tus contactos de emergencia?`)) return;
    abrir(null);
    setQuitando(c.id);
    try {
      setLista(await quitarContacto(user, c.id));
      setMensaje("Contacto quitado.");
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setQuitando(null);
    }
  };

  if (!lista) {
    return error ? (
      <div className="flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <button type="button" onClick={() => { setError(""); setIntento((n) => n + 1); }} className={SECUNDARIO}>Reintentar</button>
      </div>
    ) : (
      <p role="status" className="text-sm text-slate-500 dark:text-slate-400">Cargando tus contactos…</p>
    );
  }

  return (
    <div className="space-y-3">
      {lista.length > 0 && (
        <ul className="space-y-3">
          {lista.map((c) => (
            <li key={c.id}>
              {abierto === c.id ? (
                <Formulario inicial={c} enfocar onGuardar={(d) => guardar(d, c.id)} onCancelar={() => abrir(null)} />
              ) : (
                <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 py-3 pl-4 pr-2 dark:border-slate-800 dark:bg-slate-800/40">
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm font-semibold text-slate-900 dark:text-slate-100">{c.nombre}</p>
                    <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                      {c.parentesco} · <span className="whitespace-nowrap tabular-nums">{c.telefono}</span>
                    </p>
                  </div>
                  <div className="flex flex-shrink-0">
                    <button type="button" onClick={() => abrir(c.id)} disabled={ocupado} title="Corregir" aria-label={`Corregir a ${c.nombre}`}
                      className={`${ICONO} hover:text-blue-700 dark:hover:text-cyan-300`}><Pencil size={16} /></button>
                    <button type="button" onClick={() => void quitar(c)} disabled={ocupado} title="Quitar" aria-label={`Quitar a ${c.nombre}`}
                      className={`${ICONO} hover:text-red-600 dark:hover:text-red-400`}><Trash2 size={16} /></button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Sin contactos, el formulario ya está a la vista. */}
      {abierto === "nuevo" || lista.length === 0 ? (
        <Formulario key={`nuevo-${lista.length}`} inicial={contactoVacio()} enfocar={abierto === "nuevo"}
          onGuardar={(d) => guardar(d)} onCancelar={lista.length > 0 ? () => abrir(null) : undefined} />
      ) : abierto !== null ? null : lista.length < MAX_CONTACTOS_EMERGENCIA ? (
        <button type="button" onClick={() => abrir("nuevo")}
          className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 hover:bg-blue-100 dark:border-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-200 dark:hover:bg-cyan-950 transition-colors">
          <Plus size={16} />
          Agregar otro contacto
        </button>
      ) : (
        <p className="text-xs text-slate-500 dark:text-slate-400">Ya tienes {MAX_CONTACTOS_EMERGENCIA} contactos, el máximo. Quita uno para agregar otro.</p>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2">{error}</p>
      )}
      {mensaje && <p role="status" className="text-sm text-emerald-700 dark:text-emerald-300">{mensaje}</p>}
    </div>
  );
}
