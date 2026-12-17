"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  collection, doc, onSnapshot, query, where, orderBy, limit,
} from "@/lib/firestoreMeter";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { apoyaComiteLesiones } from "@/lib/accesoComiteLesiones";
import { DOC_RESUMEN_CERTIFICACIONES, conteoCertificaciones } from "@/lib/certificacionesRnpn";
import { getLecturaConfirmada } from "@/lib/fallecidos";
import {
  DOC_RESUMEN_SIS,
  avisoDeSolicitudSis,
  conteoDelResumen,
  hayLlegadaNueva,
  llegadasDelResumen,
  pendientesParaRol,
  solicitudesPorAvisar,
  veReposicionesSis,
  type LlegadasSis,
  type SolicitudSisResumen,
} from "@/lib/solicitudesSisResumen";
import type { NotificacionFallecido } from "@/types";

export type TipoNotif =
  | "fallecido" | "traslado" | "traslado_externo" | "alta" | "psicologia"
  | "incapacidad" | "anexo5" | "impresion" | "recepcion" | "conapina"
  | "solicitud_lesion" | "reposicion" | "solicitud_usuario_sis" | "uci_eliminacion" | "simmow_reporte"
  | "certificacion_rnpn";

export interface NotifToast {
  id: string;
  tipo: TipoNotif;
  titulo: string;
  mensaje: string;
}

export interface Pendientes {
  fallecidos: number;
  traslados: number;
  trasladosExternos: number;
  altas: number;
  incapacidades: number;
  anexo5: number;
  impresiones: number;
  recepciones: number;
  conapina: number;
  // Solicitudes de notificación del comité difundidas al área médica.
  solicitudesLesion: number;
  // Reposiciones de incapacidad que ESDOMED asignó a este médico y siguen por completar.
  reposiciones: number;
  // Solicitudes de creación de usuario SIS todavía sin gestionar.
  solicitudesSis: number;
  // De esas, las reposiciones de firma médica (ya van en `solicitudesSis`: no suman al total).
  reposicionesSis: number;
  // Solicitudes administrativas pendientes.
  cuidadosCriticosEliminacion: number;
  simmowReportes: number;
  // Certificaciones del RNPN: para ESDOMED, por confirmar; para Trabajo Social, las no recibidas.
  certificacionesRnpn: number;
  total: number;
}

interface NotificacionesContextType {
  pendientes: Pendientes;
  toasts: NotifToast[];
  dismissToast: (id: string) => void;
}

const Ctx = createContext<NotificacionesContextType>({
  pendientes: { fallecidos: 0, traslados: 0, trasladosExternos: 0, altas: 0, incapacidades: 0, anexo5: 0, impresiones: 0, recepciones: 0, conapina: 0, solicitudesLesion: 0, reposiciones: 0, solicitudesSis: 0, reposicionesSis: 0, cuidadosCriticosEliminacion: 0, simmowReportes: 0, certificacionesRnpn: 0, total: 0 },
  toasts: [],
  dismissToast: () => {},
});

type Doc = Record<string, unknown>;
const s = (v: unknown) => (v == null ? "" : String(v));

export function NotificacionesProvider({ children }: { children: ReactNode }) {
  const { profile, user } = useAuth();

  const [counts, setCounts] = useState<Omit<Pendientes, "total">>({
    fallecidos: 0, traslados: 0, trasladosExternos: 0, altas: 0, incapacidades: 0, anexo5: 0, impresiones: 0, recepciones: 0, conapina: 0, solicitudesLesion: 0, reposiciones: 0, solicitudesSis: 0, reposicionesSis: 0, cuidadosCriticosEliminacion: 0, simmowReportes: 0, certificacionesRnpn: 0,
  });
  const [toasts, setToasts] = useState<NotifToast[]>([]);

  const esEsdomed    = profile?.role === "esdomed" || profile?.role === "asistente_esdomed" || profile?.role === "admin";
  const esMedico     = profile?.role === "medico";
  const puedeAltas   = esEsdomed || profile?.role === "trabajo_social";
  const esPsicologia = profile?.role === "psicologia";
  const esTS         = profile?.role === "trabajo_social";
  const esComiteLesiones = profile?.role === "comite_lesiones";
  const puedeVerSolicitudesSis = profile?.role === "admin" || profile?.role === "medico_licenciado_dimes" || profile?.role === "asistente_esdomed";
  // Psicología, Trabajo Social y los médicos marcados apoyan el trámite del
  // comité: comparten sus vistas y su bandeja de avisos.
  const cuentaConapina = esComiteLesiones || esPsicologia || esTS || apoyaComiteLesiones(profile);
  // Psicología y Trabajo Social comparten la revisión de fallecidos (confirmar "visto").
  const revisaFallecidos = esPsicologia || esTS;
  const psUid        = profile?.uid;

  const addToast = useCallback((toast: Omit<NotifToast, "id">) => {
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2);
    setToasts(prev => [...prev.slice(-3), { ...toast, id }]);
  }, []);
  const dismissToast = useCallback((id: string) => setToasts(prev => prev.filter(t => t.id !== id)), []);
  const setCount = useCallback(
    (k: keyof Omit<Pendientes, "total">, n: number) => setCounts(prev => (prev[k] === n ? prev : { ...prev, [k]: n })),
    [],
  );

  // ── Contadores de pendientes: listener en vivo SOLO de los pendientes ──
  // Antes eran conteos por agregación cada 2 min + en cada focus, también con la
  // pestaña oculta: ~57-63 mil lecturas/día medidas (cada count cobra mínimo 1).
  // Los pendientes son pocos (0-5 por colección): el listener cobra esos al montar
  // y luego 1 lectura por cada cambio; con la pestaña quieta no cuesta nada. Las
  // bandejas escuchan la misma consulta (`estado == pendiente`) y el SDK la comparte.
  useEffect(() => {
    if (!esEsdomed && !puedeAltas) return;
    const fuentes: { k: keyof Omit<Pendientes, "total">; coll: string; gate: boolean }[] = [
      { k: "fallecidos", coll: "notificaciones_fallecidos", gate: esEsdomed },
      { k: "traslados", coll: "traslados", gate: esEsdomed },
      { k: "trasladosExternos", coll: "traslados_externos", gate: esEsdomed },
      { k: "incapacidades", coll: "incapacidades", gate: esEsdomed },
      { k: "anexo5", coll: "anexo5", gate: esEsdomed },
      { k: "impresiones", coll: "solicitudes_impresion", gate: esEsdomed },
      { k: "altas", coll: "notificaciones_altas", gate: puedeAltas },
    ];
    const unsubs = fuentes.filter(f => f.gate).map(f =>
      onSnapshot(
        query(collection(db, f.coll), where("estado", "==", "pendiente")),
        snap => setCount(f.k, snap.size),
        () => { /* el contador no es crítico */ },
      ),
    );
    return () => unsubs.forEach(u => u());
  }, [esEsdomed, puedeAltas, setCount]);

  // ── Toasts de nuevos registros: 1 documento por colección (el más reciente) ──
  // Detecta cuando aparece un id nuevo en la cima; lee solo 1 doc por colección.
  useEffect(() => {
    if (!esEsdomed && !puedeAltas) return;
    const fuentes: { coll: string; gate: boolean; tipo: TipoNotif; titulo: string; msg: (d: Doc) => string }[] = [
      { coll: "notificaciones_fallecidos", gate: esEsdomed, tipo: "fallecido", titulo: "Nuevo fallecido notificado", msg: d => `${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}` },
      { coll: "traslados", gate: esEsdomed, tipo: "traslado", titulo: "Nueva solicitud de traslado", msg: d => `Exp. ${s(d.pacienteExpediente)} · ${s(d.servicioOrigen)} → ${s(d.servicioDestino) || "—"}` },
      { coll: "traslados_externos", gate: esEsdomed, tipo: "traslado_externo", titulo: "Nuevo traslado a otro hospital", msg: d => `Exp. ${s(d.pacienteExpediente)} → ${s(d.establecimientoDestino)}` },
      { coll: "incapacidades", gate: esEsdomed, tipo: "incapacidad", titulo: "Nueva solicitud de incapacidad", msg: d => `${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}` },
      { coll: "anexo5", gate: esEsdomed, tipo: "anexo5", titulo: "Nueva solicitud de Anexo 5", msg: d => `${s(d.nombrePaciente)}` },
      { coll: "solicitudes_impresion", gate: esEsdomed, tipo: "impresion", titulo: "Nueva solicitud de impresión", msg: d => `${s(d.descripcion) || "Documento"}` },
      { coll: "notificaciones_altas", gate: puedeAltas, tipo: "alta", titulo: "Nueva notificación de alta", msg: d => `${s(d.pacienteNombre)} · ${s(d.tipoAlta)}` },
    ];
    const unsubs = fuentes.filter(f => f.gate).map(f => {
      let known: string | null = null;
      return onSnapshot(
        query(collection(db, f.coll), orderBy("creadoEn", "desc"), limit(1)),
        snap => {
          const d0 = snap.docs[0];
          if (!d0) return;
          if (known === null) { known = d0.id; return; }
          if (d0.id !== known) { known = d0.id; addToast({ tipo: f.tipo, titulo: f.titulo, mensaje: f.msg(d0.data()) }); }
        },
      );
    });
    return () => unsubs.forEach(u => u());
  }, [esEsdomed, puedeAltas, addToast]);

  // ── Psicología confirmó lectura de un fallecido → aviso a ESDOMED (limit 40) ──
  const knownPsConfirm = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!esEsdomed) return;
    knownPsConfirm.current = null;
    const q = query(collection(db, "notificaciones_fallecidos"), orderBy("creadoEn", "desc"), limit(40));
    return onSnapshot(q, snap => {
      const confirmados = new Set(snap.docs.filter(d => d.data().recibeDePs).map(d => d.id));
      if (knownPsConfirm.current === null) { knownPsConfirm.current = confirmados; return; }
      snap.docs.forEach(doc => {
        const d = doc.data();
        if (d.recibeDePs && !knownPsConfirm.current!.has(doc.id)) {
          const areaConfirma = d.recibeDePsRol === "trabajo_social" ? "Trabajo Social" : "Psicología";
          addToast({ tipo: "psicologia", titulo: `${areaConfirma} confirmó lectura`, mensaje: `${s(d.recibeDePs)} · ${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}` });
        }
      });
      knownPsConfirm.current = confirmados;
    });
  }, [esEsdomed, addToast]);

  // ── Psicología: recepciones asignadas a este usuario (consulta pequeña por uid) ──
  const knownRecepciones = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!esPsicologia || !psUid) return;
    knownRecepciones.current = null;
    const q = query(collection(db, "notificaciones_fallecidos"), where("recibeDePsUid", "==", psUid));
    return onSnapshot(q, snap => {
      const porConfirmar = snap.docs.filter(d => !d.data().recibeDePsConfirmado);
      const ids = new Set(porConfirmar.map(d => d.id));
      if (knownRecepciones.current === null) {
        knownRecepciones.current = ids;
      } else {
        porConfirmar.forEach(doc => {
          if (!knownRecepciones.current!.has(doc.id)) {
            const d = doc.data();
            addToast({ tipo: "recepcion", titulo: "Nueva recepción asignada", mensaje: `${d.recibeDePsEntregadoPor ? `Entregado por ${s(d.recibeDePsEntregadoPor)} · ` : ""}${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}` });
          }
        });
        knownRecepciones.current = ids;
      }
      setCount("recepciones", porConfirmar.length);
    });
  }, [esPsicologia, psUid, addToast, setCount]);

  // ── Psicología / Trabajo Social: fallecidos por revisar (sin "visto" del área) — limit 40 ──
  const knownVistos = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!revisaFallecidos) return;
    knownVistos.current = null;
    const q = query(collection(db, "notificaciones_fallecidos"), orderBy("creadoEn", "desc"), limit(40));
    return onSnapshot(q, snap => {
      // "Sin visto" = sin lectura confirmada por el área (lecturaPor / getLecturaConfirmada),
      // NO el campo recibeDePs (que es la asignación de certificado que hace ESDOMED). Así el
      // contador coincide con lo que la página marca Visto/Pendiente y baja al confirmar.
      const sinVisto = snap.docs.filter(d => !getLecturaConfirmada({ id: d.id, ...d.data() } as NotificacionFallecido));
      const ids = new Set(sinVisto.map(d => d.id));
      if (knownVistos.current === null) {
        knownVistos.current = ids;
      } else {
        sinVisto.forEach(doc => {
          if (!knownVistos.current!.has(doc.id)) {
            const d = doc.data();
            addToast({ tipo: "fallecido", titulo: "Nuevo fallecido por revisar", mensaje: `${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}` });
          }
        });
        knownVistos.current = ids;
      }
      setCount("fallecidos", sinVisto.length);
    });
  }, [revisaFallecidos, addToast, setCount]);

  // ── Comité de Lesiones: notificaciones CONAPINA/FGR pendientes de acuse ──
  // Un solo listener sobre las PENDIENTES: da el contador vivo del globo y
  // detecta las nuevas para el toast (antes: conteo cada 2 min + focus y otro
  // listener del más reciente).
  // El comité solo tiene una acción pendiente: recibir el caso. El aviso a
  // CONAPINA / la Fiscalía ya lo dio el médico y viene declarado en la
  // notificación, así que una recibida no deja nada por hacer.
  const knownConapina = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!cuentaConapina) return;
    knownConapina.current = null;
    const q = query(collection(db, "notificaciones_conapina_fgr"), where("estado", "==", "pendiente"));
    return onSnapshot(q, snap => {
      const ids = new Set(snap.docs.map(d => d.id));
      if (knownConapina.current !== null) {
        snap.docs.forEach(doc => {
          if (!knownConapina.current!.has(doc.id)) {
            const d = doc.data();
            addToast({
              tipo: "conapina",
              titulo: "Nueva notificación CONAPINA/FGR",
              mensaje: `${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}`,
            });
          }
        });
      }
      knownConapina.current = ids;
      setCount("conapina", snap.size);
    }, () => { /* el contador no es crítico */ });
  }, [cuentaConapina, addToast, setCount]);

  // ── Médicos: solicitudes de notificación difundidas por el comité ──
  // Un solo listener sobre las PENDIENTES (son pocas por diseño: las crea el
  // comité a mano): da el contador vivo del globo y detecta las nuevas para el
  // toast, sin poll ni conteo por agregación.
  const knownSolicitudes = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!esMedico) return;
    knownSolicitudes.current = null;
    const q = query(collection(db, "solicitudes_notificacion_lesion"), where("estado", "==", "pendiente"));
    return onSnapshot(q, snap => {
      const ids = new Set(snap.docs.map(d => d.id));
      if (knownSolicitudes.current === null) {
        knownSolicitudes.current = ids;
      } else {
        snap.docs.forEach(doc => {
          if (!knownSolicitudes.current!.has(doc.id)) {
            const d = doc.data();
            addToast({
              tipo: "solicitud_lesion",
              titulo: "El comité solicita una notificación",
              mensaje: `${s(d.pacienteNombre)} · Exp. ${s(d.expediente)}`,
            });
          }
        });
        knownSolicitudes.current = ids;
      }
      setCount("solicitudesLesion", snap.size);
    });
  }, [esMedico, addToast, setCount]);

  // ── Médicos: reposiciones de incapacidad asignadas por ESDOMED, por completar ──
  // Consulta pequeña acotada por uid (solo igualdades → sin índice compuesto):
  // contador vivo del globo + toast cuando ESDOMED asigna una nueva.
  const knownReposiciones = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!esMedico || !psUid) return;
    knownReposiciones.current = null;
    const q = query(
      collection(db, "incapacidades"),
      where("medicoId", "==", psUid),
      where("origen", "==", "reposicion"),
      where("estado", "==", "pendiente_medico"),
    );
    return onSnapshot(q, snap => {
      const ids = new Set(snap.docs.map(d => d.id));
      if (knownReposiciones.current === null) {
        knownReposiciones.current = ids;
      } else {
        snap.docs.forEach(doc => {
          if (!knownReposiciones.current!.has(doc.id)) {
            const d = doc.data();
            addToast({
              tipo: "reposicion",
              titulo: "Reposición de incapacidad asignada",
              mensaje: `${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}`,
            });
          }
        });
        knownReposiciones.current = ids;
      }
      setCount("reposiciones", snap.size);
    });
  }, [esMedico, psUid, addToast, setCount]);

  // ── Administración / DIMES: solicitudes SIS pendientes ──
  // Las solicitudes traen datos personales y no se abren al navegador, así que
  // el globo escucha un documento con solo los conteos, que el servidor publica
  // cuando entra o cambia de estado una solicitud (`solicitudesSisResumen.ts`).
  // Antes se sondeaba la API cada 2 minutos por pestaña y cada sondeo releía
  // todas las pendientes: 40–50 mil lecturas al día. La API ya solo se llama
  // cuando entra una solicitud, para saber a quién anunciar. Lo que ya estaba
  // al abrir el panel muestra el número, sin avisos.
  useEffect(() => {
    if (!puedeVerSolicitudesSis || !user) return;
    const veReposiciones = veReposicionesSis(profile?.role);
    let activo = true;
    let llegadas: LlegadasSis | null = null;
    let sembrado = false;
    const avisadas = new Set<string>();

    const pedirResumen = async (): Promise<{ pendientes?: number; solicitudes?: SolicitudSisResumen[] } | null> => {
      try {
        const token = await user.getIdToken();
        const res = await fetch("/api/solicitudes-usuarios-sis?resumen=pendientes&fresco=1", {
          headers: { Authorization: `Bearer ${token}` },
        });
        return res.ok ? await res.json() : null;
      } catch {
        // El contador no debe interrumpir el resto del panel si hay un fallo temporal.
        return null;
      }
    };

    const dejarDeEscuchar = onSnapshot(
      doc(db, DOC_RESUMEN_SIS.coleccion, DOC_RESUMEN_SIS.id),
      // Con la copia local, el primer dato puede ser de la sesión anterior: el
      // punto de partida de los avisos se toma del servidor, y para saber cuándo
      // respondió hace falta recibir también los cambios de metadatos.
      { includeMetadataChanges: true },
      (snap) => {
        const delServidor = !snap.metadata.fromCache;
        if (!snap.exists()) {
          // Primer uso: el resumen aún no existe. La API lo publica al pedírselo
          // y este mismo listener lo recibe; mientras, vale el número que devuelve.
          if (!delServidor || sembrado) return;
          sembrado = true;
          void pedirResumen().then((data) => {
            if (activo && data && llegadas === null) setCount("solicitudesSis", Number(data.pendientes) || 0);
          });
          return;
        }
        const datos = snap.data();
        const conteo = conteoDelResumen(datos);
        setCount("solicitudesSis", pendientesParaRol(conteo, veReposiciones));
        // Para la pestaña de reposiciones de la bandeja; DIMES no las ve.
        setCount("reposicionesSis", veReposiciones ? conteo.reposiciones : 0);

        const ahora = llegadasDelResumen(datos, veReposiciones);
        if (llegadas === null) {
          if (delServidor) llegadas = ahora;
          return;
        }
        if (!hayLlegadaNueva(llegadas, ahora)) return;
        const desde = llegadas;
        llegadas = ahora;
        void pedirResumen().then((data) => {
          if (!activo || !data) return;
          for (const solicitud of solicitudesPorAvisar(data.solicitudes ?? [], desde, avisadas)) {
            avisadas.add(solicitud.id);
            addToast({ tipo: "solicitud_usuario_sis", ...avisoDeSolicitudSis(solicitud) });
          }
        });
      },
      () => { /* el contador no es crítico */ },
    );
    return () => { activo = false; dejarDeEscuchar(); };
  }, [puedeVerSolicitudesSis, user, profile?.role, addToast, setCount]);

  // ── ESDOMED / Trabajo Social: certificaciones del RNPN ──
  // La colección no se abre al navegador: se escucha el documento con los
  // conteos, que el servidor mueve junto con cada certificación. A ESDOMED se le
  // avisa cuando llega una entrega y a Trabajo Social cuando se le devuelve una.
  useEffect(() => {
    if (!esEsdomed && !esTS) return;
    let vista: number | null = null;
    return onSnapshot(
      doc(db, DOC_RESUMEN_CERTIFICACIONES.coleccion, DOC_RESUMEN_CERTIFICACIONES.id),
      { includeMetadataChanges: true },
      (snap) => {
        const datos = snap.data();
        const conteo = conteoCertificaciones(datos);
        const pendientesMias = esTS ? conteo.noRecibidas : conteo.porConfirmar;
        setCount("certificacionesRnpn", pendientesMias);
        // La copia local puede ser de otro día: el punto de partida de los avisos sale del servidor.
        if (snap.metadata.fromCache) return;
        const hora = (datos?.[esTS ? "devueltaEn" : "llegoEn"] as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        if (vista !== null && hora > vista) {
          addToast(esTS
            ? { tipo: "certificacion_rnpn", titulo: "ESDOMED no recibió una certificación RNPN", mensaje: "Revisa el motivo para corregirla o volver a entregarla." }
            : { tipo: "certificacion_rnpn", titulo: "Trabajo Social entregó certificaciones RNPN", mensaje: `${pendientesMias} por confirmar` });
        }
        vista = hora;
      },
      () => { /* el contador no es crítico */ },
    );
  }, [esEsdomed, esTS, addToast, setCount]);

  // ── Admin: solicitudes de eliminación de fichas UCI/UCIN ──
  const knownEliminacionesCriticas = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!profile || profile.role !== "admin") return;
    knownEliminacionesCriticas.current = null;
    const q = query(collection(db, "fichas_cuidados_criticos"), where("solicitudEliminacion.estado", "==", "pendiente"));
    return onSnapshot(q, snap => {
      const ids = new Set(snap.docs.map(d => d.id));
      if (knownEliminacionesCriticas.current === null) {
        knownEliminacionesCriticas.current = ids;
      } else {
        snap.docs.forEach(doc => {
          if (!knownEliminacionesCriticas.current!.has(doc.id)) {
            const d = doc.data();
            const solicitud = d.solicitudEliminacion as Doc | undefined;
            addToast({
              tipo: "uci_eliminacion",
              titulo: "Solicitud de eliminación UCI/UCIN",
              mensaje: `${s(d.pacienteNombre)} · Exp. ${s(d.pacienteExpediente)}${solicitud?.solicitadoPorNombre ? ` · ${s(solicitud.solicitadoPorNombre)}` : ""}`,
            });
          }
        });
        knownEliminacionesCriticas.current = ids;
      }
      setCount("cuidadosCriticosEliminacion", snap.size);
    });
  }, [profile, addToast, setCount]);

  // ── Admin: reportes técnicos pendientes de SIMMOW (Vault Boy) ──
  const knownReportesSimmow = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!profile || profile.role !== "admin") return;
    knownReportesSimmow.current = null;
    const q = query(collection(db, "reportes_bugs_simmow"), where("estado", "==", "pendiente"));
    return onSnapshot(q, snap => {
      const ids = new Set(snap.docs.map(d => d.id));
      if (knownReportesSimmow.current === null) {
        knownReportesSimmow.current = ids;
      } else {
        snap.docs.forEach(doc => {
          if (!knownReportesSimmow.current!.has(doc.id)) {
            const d = doc.data();
            addToast({
              tipo: "simmow_reporte",
              titulo: "Nuevo reporte técnico SIMMOW",
              mensaje: `${s(d.nombreUsuario)}${s(d.expediente) ? ` · Exp. ${s(d.expediente)}` : ""}`,
            });
          }
        });
        knownReportesSimmow.current = ids;
      }
      setCount("simmowReportes", snap.size);
    });
  }, [profile, addToast, setCount]);

  const pendientes: Pendientes = {
    ...counts,
    total: counts.fallecidos + counts.traslados + counts.trasladosExternos + counts.altas + counts.incapacidades + counts.anexo5 + counts.impresiones + counts.recepciones + counts.conapina + counts.solicitudesLesion + counts.reposiciones + counts.solicitudesSis + counts.cuidadosCriticosEliminacion + counts.simmowReportes + counts.certificacionesRnpn,
  };

  return (
    <Ctx.Provider value={{ pendientes, toasts, dismissToast }}>
      {children}
    </Ctx.Provider>
  );
}

export const useNotificaciones = () => useContext(Ctx);
