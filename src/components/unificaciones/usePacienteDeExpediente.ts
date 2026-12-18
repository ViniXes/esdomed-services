"use client";

import { useEffect, useState } from "react";
import { useSis } from "@/components/sis/api";
import { esExpedienteUnificable, normalizarExpediente, type PacienteDeExpediente } from "@/lib/unificacionesExpediente";

export interface BusquedaExpediente<T extends PacienteDeExpediente = PacienteDeExpediente> {
  /** "incompleto": todavía no es un expediente con su año. */
  estado: "incompleto" | "buscando" | "encontrado" | "no_encontrado" | "error";
  /** Lo que respondió services, también si no conoce el nombre. */
  paciente: T | null;
}

const ESPERA_MS = 350;

/**
 * Busca en services de quién es un expediente, cuando ya se terminó de escribir.
 * `ruta`: la API que responde; `acepta`: qué expedientes busca (la API debe aceptar los mismos).
 */
export function usePacienteDeExpediente<T extends PacienteDeExpediente = PacienteDeExpediente>(
  texto: string, activa: boolean, ruta = "/api/unificaciones-expediente/paciente", acepta = esExpedienteUnificable,
): BusquedaExpediente<T> {
  const { llamar, listo } = useSis();
  const [traido, setTraido] = useState<{ expediente: string; paciente: T | null } | null>(null);
  const normalizado = normalizarExpediente(texto);
  const expediente = acepta(normalizado) ? normalizado : "";

  useEffect(() => {
    if (!expediente || !listo || !activa) return;
    let vivo = true;
    const reloj = window.setTimeout(() => {
      llamar<T>(`${ruta}?expediente=${encodeURIComponent(expediente)}`)
        .then((paciente) => { if (vivo) setTraido({ expediente, paciente }); })
        .catch(() => { if (vivo) setTraido({ expediente, paciente: null }); });
    }, ESPERA_MS);
    return () => { vivo = false; window.clearTimeout(reloj); };
  }, [llamar, listo, activa, ruta, expediente]);

  if (!expediente) return { estado: "incompleto", paciente: null };
  if (traido?.expediente !== expediente) return { estado: "buscando", paciente: null };
  if (!traido.paciente) return { estado: "error", paciente: null };
  return { estado: traido.paciente.nombre ? "encontrado" : "no_encontrado", paciente: traido.paciente };
}
