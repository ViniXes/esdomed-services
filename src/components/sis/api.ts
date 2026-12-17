"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";

// Llamadas a las API del SIS con la sesión de quien está dentro. Las colecciones
// del SIS no tienen reglas: el navegador nunca las lee, todo pasa por aquí.

/** Lo que respondió una API del SIS cuando no pudo: el mensaje ya es el que se muestra. */
export class ErrorSis extends Error {
  estado: number;
  datos: Record<string, unknown>;

  constructor(mensaje: string, estado: number, datos: Record<string, unknown> = {}) {
    super(mensaje);
    this.name = "ErrorSis";
    this.estado = estado;
    this.datos = datos;
  }
}

export function mensajeError(e: unknown, porDefecto = "No se pudo completar. Intenta de nuevo."): string {
  return e instanceof Error && e.message ? e.message : porDefecto;
}

type Metodo = "GET" | "POST" | "PATCH" | "DELETE";

export interface ApiSis {
  /** Hay sesión: ya se puede llamar. */
  listo: boolean;
  llamar: <T>(ruta: string, metodo?: Metodo, cuerpo?: unknown) => Promise<T>;
  /** Sube un archivo (multipart, campo `archivo`). */
  subir: (ruta: string, archivo: File) => Promise<void>;
  /** Baja un archivo privado y lo guarda con ese nombre. */
  descargar: (ruta: string, nombre: string) => Promise<void>;
}

export function useSis(): ApiSis {
  const { user } = useAuth();

  const pedir = useCallback(async (ruta: string, inicio: RequestInit = {}): Promise<Response> => {
    if (!user) throw new ErrorSis("Sesión no iniciada.", 401);
    let respuesta: Response;
    try {
      respuesta = await fetch(ruta, {
        ...inicio,
        headers: { ...(inicio.headers ?? {}), Authorization: `Bearer ${await user.getIdToken()}` },
      });
    } catch {
      throw new ErrorSis("Sin conexión. Revisa la red e intenta de nuevo.", 0);
    }
    if (!respuesta.ok) {
      const datos = await respuesta.json().catch(() => ({}));
      throw new ErrorSis(typeof datos.error === "string" ? datos.error : "", respuesta.status, datos);
    }
    return respuesta;
  }, [user]);

  const llamar = useCallback<ApiSis["llamar"]>(async (ruta, metodo = "GET", cuerpo) => {
    const respuesta = await pedir(ruta, {
      method: metodo,
      ...(cuerpo === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }),
    });
    return respuesta.json().catch(() => ({}));
  }, [pedir]);

  const subir = useCallback<ApiSis["subir"]>(async (ruta, archivo) => {
    const formulario = new FormData();
    formulario.set("archivo", archivo);
    // Sin Content-Type: el navegador pone el del formulario con su separador.
    await pedir(ruta, { method: "POST", body: formulario });
  }, [pedir]);

  const descargar = useCallback<ApiSis["descargar"]>(async (ruta, nombre) => {
    const respuesta = await pedir(ruta);
    const url = URL.createObjectURL(await respuesta.blob());
    const enlace = document.createElement("a");
    enlace.href = url;
    enlace.download = nombre;
    enlace.click();
    URL.revokeObjectURL(url);
  }, [pedir]);

  return useMemo(() => ({ listo: Boolean(user), llamar, subir, descargar }), [user, llamar, subir, descargar]);
}

/**
 * Datos traídos de una API del SIS. `recargar()` los vuelve a pedir ("Actualizar"
 * o después de guardar algo); mientras llegan los nuevos se siguen viendo los
 * anteriores, también si cambia la ruta (un filtro). Con `activa` en falso no pide nada (quien no tiene permiso).
 */
export function useDatosSis<T>(ruta: string, errorCarga: string, activa = true) {
  const { llamar, listo } = useSis();
  const [vuelta, setVuelta] = useState(0);
  const [traido, setTraido] = useState<{ datos: T | null; ruta: string; vuelta: number; error: string } | null>(null);

  useEffect(() => {
    if (!listo || !activa) return;
    let vivo = true;
    llamar<T>(ruta)
      .then((datos) => { if (vivo) setTraido({ datos, ruta, vuelta, error: "" }); })
      .catch((e) => { if (vivo) setTraido((antes) => ({ datos: antes?.datos ?? null, ruta, vuelta, error: mensajeError(e, errorCarga) })); });
    return () => { vivo = false; };
  }, [llamar, listo, activa, ruta, vuelta, errorCarga]);

  const recargar = useCallback(() => setVuelta((v) => v + 1), []);
  const alDia = traido?.vuelta === vuelta && traido.ruta === ruta;
  const datos = traido?.datos ?? null;
  return {
    datos,
    /** Todavía no ha llegado nada: se muestran las filas en gris. */
    sinDatos: datos === null && !alDia,
    /** Está pidiendo (la primera vez o al actualizar). */
    cargando: !alDia,
    error: alDia ? traido.error : "",
    recargar,
  };
}

/** Un aviso que se quita solo (lo que se acaba de guardar). */
export function useAvisoTemporal(ms = 6000): [string, (texto: string) => void] {
  const [texto, setTexto] = useState("");
  const reloj = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mostrar = useCallback((nuevo: string) => {
    if (reloj.current) clearTimeout(reloj.current);
    setTexto(nuevo);
    if (nuevo) reloj.current = setTimeout(() => setTexto(""), ms);
  }, [ms]);

  useEffect(() => () => { if (reloj.current) clearTimeout(reloj.current); }, []);
  return [texto, mostrar];
}
