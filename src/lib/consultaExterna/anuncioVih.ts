import type { LlamadoPantalla } from "./circuito";

// Invitación del Día Mundial del VIH (pedido del usuario, 2026-12-02). La envía
// la cuenta speaker desde Mensajes a pantalla y va en la misma lista de llamados
// que lee cada TV, así que sale en todas a la vez. Las pantallas la reconocen
// por su id y la muestran con el lazo rojo; no queda en "Últimos llamados" y un
// llamado real la corta y se le adelanta. Una pantalla vieja (sin actualizar)
// la vería como un mensaje: "Día Mundial del VIH · Acercarse a Stand conmemorativo".

const CITA_ID = "anuncio-vih";

export const TITULO_ANUNCIO_VIH = "Día Mundial del VIH";
export const TEXTO_ANUNCIO_VIH = "Le hacemos una atenta invitación a participar en la toma de pruebas de VIH.";
export const DESTINO_ANUNCIO_VIH = "Stand conmemorativo";
/** Lo que dice la voz (pasa por el diccionario de pronunciación, como todo llamado). */
export const VOZ_ANUNCIO_VIH = `${TITULO_ANUNCIO_VIH}. ${TEXTO_ANUNCIO_VIH} Acérquese al stand conmemorativo.`;

export function esAnuncioVih(l: { id: string }): boolean {
  return l.id.startsWith(CITA_ID + "#");
}

/** La invitación como entrada de la lista de llamados. Enviarla otra vez reemplaza la anterior. */
export function crearAnuncioVih(porNombre: string, ahora = Date.now()): LlamadoPantalla {
  return {
    id: `${CITA_ID}#${ahora}`,
    citaId: CITA_ID,
    paciente: TITULO_ANUNCIO_VIH,
    destino: DESTINO_ANUNCIO_VIH,
    enMs: ahora,
    manual: true,
    mensaje: true,
    porNombre,
  };
}
