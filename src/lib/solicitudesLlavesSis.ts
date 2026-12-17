import type { EstadoSolicitudLlaveSis } from "@/types";

// Las reposiciones empezaron siendo de la llave (archivo de firma) y desde
// 2026-12-17 son del usuario del SIS. Solo cambiaron los textos: rutas, estados y
// campos conservan "llave" para no tocar lo ya guardado.
export const ESTADO_SOLICITUD_LLAVE_SIS_LABEL: Record<EstadoSolicitudLlaveSis, string> = {
  pendiente: "Pendiente",
  en_proceso: "En proceso",
  llave_generada: "Usuario generado",
  entregada: "Entregada",
  rechazada: "Rechazada",
};
