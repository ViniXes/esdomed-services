"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, FileBadge, FileX2, SearchX, Send } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotificaciones } from "@/contexts/NotificacionesContext";
import { useAvisoTemporal, useDatosSis, useSis } from "@/components/sis/api";
import { DialogoMotivo } from "@/components/sis/DialogoMotivo";
import { BotonActualizar, BotonExcel, Buscador, FiltroPeriodo } from "@/components/sis/filtros";
import { Aviso, FilasCargando, Hero, PestanasHero, Vacio, botonHero, botonSecundario, tarjeta } from "@/components/sis/ui";
import { RUTA_ENTREGAR_CERTIFICACIONES, entregaCertificaciones, veCertificaciones } from "@/lib/accesoCertificacionesRnpn";
import { hoyElSalvador } from "@/lib/sisFormato";
import { rangoDelPeriodo, type PeriodoUnificaciones, type RangoFechas } from "@/lib/unificacionesExpediente";
import {
  FECHA_INICIO_CERTIFICACIONES, coincideCertificacion, contarPendientes, filasExcelCertificaciones, nombreCertificacion, type Certificacion,
} from "@/lib/certificacionesRnpn";
import { DialogoRecibir } from "./DialogoRecibir";
import { FichaCertificacion, type AccionEnDialogo } from "./FichaCertificacion";
import { FilaCertificacion } from "./FilaCertificacion";
import { Pendientes } from "./Pendientes";

// Certificaciones del RNPN que Trabajo Social le entrega a ESDOMED. Las dos áreas
// abren esta pantalla: cambia qué puede hacer cada una, no lo que ven. Primero lo
// pendiente y aparte el registro completo, de donde sale el Excel.

const RUTA_API = "/api/certificaciones-rnpn";
const VACIA: Certificacion[] = [];

type Vista = "pendientes" | "registro";

export function Certificaciones() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const { llamar } = useSis();
  const { pendientes: globos } = useNotificaciones();
  const rol = profile?.role;
  const ve = veCertificaciones(rol);
  const entrega = entregaCertificaciones(rol);

  const hoy = hoyElSalvador();
  const [vista, setVista] = useState<Vista>("pendientes");
  const [periodo, setPeriodo] = useState<PeriodoUnificaciones>("30d");
  const [elegido, setElegido] = useState<RangoFechas>({ desde: FECHA_INICIO_CERTIFICACIONES, hasta: hoy });
  const [texto, setTexto] = useState("");
  const rango = rangoDelPeriodo(periodo, hoy, elegido);

  const pendientes = useDatosSis<{ certificaciones: Certificacion[] }>(`${RUTA_API}?vista=pendientes`, "No se pudo cargar lo pendiente.", ve);
  const registro = useDatosSis<RangoFechas & { certificaciones: Certificacion[] }>(
    `${RUTA_API}?desde=${rango.desde}&hasta=${rango.hasta}`, "No se pudo cargar el registro.", ve && vista === "registro",
  );

  const [abierta, setAbierta] = useState<Certificacion | null>(null);
  const [porHacer, setPorHacer] = useState<{ accion: AccionEnDialogo; certificaciones: Certificacion[] } | null>(null);
  const [aviso, avisar] = useAvisoTemporal();
  const [errorExcel, setErrorExcel] = useState("");

  useEffect(() => {
    if (!loading && !ve) router.replace("/");
  }, [loading, ve, router]);

  // El globo del menú cambia en vivo: si no cuadra con lo que se ve, alguien movió
  // algo y se vuelve a pedir la lista (una vez por cada valor del globo).
  const mias = pendientes.datos ? contarPendientes(pendientes.datos.certificaciones)[entrega ? "noRecibidas" : "porConfirmar"] : null;
  const globo = globos.certificacionesRnpn;
  const globoAtendido = useRef<number | null>(null);
  const { recargar: recargarPendientes } = pendientes;
  useEffect(() => {
    if (mias === null || mias === globo) {
      globoAtendido.current = null;
      return;
    }
    if (globoAtendido.current === globo) return;
    globoAtendido.current = globo;
    recargarPendientes();
  }, [mias, globo, recargarPendientes]);

  // Al cambiar de período, lo que quedó del anterior no se muestra como si fuera de este.
  const delPeriodo = registro.datos?.desde === rango.desde && registro.datos.hasta === rango.hasta ? registro.datos.certificaciones : null;
  const lista = delPeriodo ?? VACIA;
  const visibles = useMemo(() => lista.filter((c) => coincideCertificacion(c, texto)), [lista, texto]);
  const buscando = texto.trim() !== "";

  if (loading || !ve) return null;

  const terminar = (mensaje: string) => {
    setPorHacer(null);
    avisar(mensaje);
    recargarPendientes();
    registro.recargar();
  };

  const recibir = async (certificaciones: Certificacion[]) => {
    const { archivadas } = await llamar<{ archivadas: number }>(`${RUTA_API}/recibir`, "POST", { ids: certificaciones.map((c) => c.id) });
    const faltaron = certificaciones.length - archivadas;
    const hecho = archivadas === 1 ? "1 certificación recibida y archivada." : `${archivadas} certificaciones recibidas y archivadas.`;
    const resto = faltaron === 1 ? "La otra ya la había atendido otra persona." : `Las otras ${faltaron} ya las había atendido otra persona.`;
    terminar(faltaron === 0 ? hecho : `${hecho} ${resto}`);
  };

  const conMotivo = async (accion: "anular" | "no_recibida", c: Certificacion, motivo: string) => {
    await llamar(`${RUTA_API}/${encodeURIComponent(c.id)}`, "PATCH", { accion, motivo });
    terminar(accion === "anular"
      ? `Certificación anulada: ${c.paciente}. Sigue en el registro.`
      : `Marcada como no recibida: ${c.paciente}. Trabajo Social ya ve el motivo.`);
  };

  const comentar = async (id: string, comentario: string) => {
    const { certificacion } = await llamar<{ certificacion: Certificacion }>(`${RUTA_API}/${encodeURIComponent(id)}`, "PATCH", { accion: "comentar", texto: comentario });
    // Si mientras tanto cerró la ficha, no se vuelve a abrir.
    setAbierta((actual) => (actual?.id === id ? certificacion : actual));
    registro.recargar();
  };

  const pedir = (accion: AccionEnDialogo, certificaciones: Certificacion[]) => {
    // La ficha es un diálogo nativo y quedaría encima del otro: se cierra antes.
    setAbierta(null);
    setPorHacer({ accion, certificaciones });
  };

  const error = (vista === "pendientes" ? pendientes.error : registro.error) || errorExcel;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <Hero
        icono={FileBadge}
        titulo="Certificaciones RNPN"
        pie={(
          <PestanasHero
            valor={vista}
            onChange={setVista}
            etiqueta="Vista"
            opciones={[
              { id: "pendientes", label: entrega ? "Pendientes" : "Por confirmar", n: mias ?? globo },
              { id: "registro", label: "Registro" },
            ]}
          />
        )}
      >
        {entrega && (
          <Link prefetch={false} href={RUTA_ENTREGAR_CERTIFICACIONES} className={botonHero}>
            <Send size={16} aria-hidden="true" />Reportar entrega
          </Link>
        )}
      </Hero>

      {aviso && <Aviso tipo="exito">{aviso}</Aviso>}
      {error && <Aviso tipo="error">{error}</Aviso>}

      {vista === "pendientes" ? (
        pendientes.datos
          ? <Pendientes lista={pendientes.datos.certificaciones} rol={rol} hoy={hoy} onAbrir={setAbierta} onAccion={pedir} />
          : pendientes.error
            ? <BotonActualizar cargando={pendientes.cargando} onClick={recargarPendientes} />
            : <FilasCargando etiqueta="Cargando lo pendiente" filas={3} />
      ) : (
        <>
          <div className="space-y-3">
            <FiltroPeriodo periodo={periodo} onPeriodo={setPeriodo} elegido={elegido} onElegir={setElegido} minimo={FECHA_INICIO_CERTIFICACIONES} hoy={hoy} />
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Buscador valor={texto} onChange={setTexto} etiqueta="Buscar por expediente, paciente, certificación o número" />
              <div className="flex gap-2">
                {/* Exporta lo que se está viendo (respeta el período y la búsqueda). */}
                <BotonExcel
                  vacio={visibles.length === 0}
                  onError={setErrorExcel}
                  className="flex-1 sm:flex-none"
                  preparar={() => ({
                    filas: filasExcelCertificaciones(visibles),
                    anchos: [34, 12, 34, 18, 14, 30, 14, 30, 17, 13, 8, 16, 14, 10, 34, 34],
                    hoja: "Certificaciones RNPN",
                    archivo: `certificaciones_rnpn_${rango.desde ? `${rango.desde}_a_${rango.hasta}` : `completo_${hoy}`}`,
                  })}
                />
                <BotonActualizar cargando={registro.cargando} onClick={registro.recargar} className="flex-1 sm:flex-none" />
              </div>
            </div>
          </div>

          {!delPeriodo ? (
            !registro.error && <FilasCargando etiqueta="Cargando el registro" />
          ) : visibles.length > 0 ? (
            <>
              <div className={`${tarjeta} @container overflow-hidden`}>
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibles.map((c) => <FilaCertificacion key={c.id} certificacion={c} hoy={hoy} onAbrir={() => setAbierta(c)} />)}
                </ul>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400" role="status">
                {buscando ? `${visibles.length} de ${lista.length}` : `${lista.length} ${lista.length === 1 ? "certificación" : "certificaciones"}`}
              </p>
            </>
          ) : buscando ? (
            <Vacio icono={SearchX} titulo={periodo === "todas" ? "Sin resultados" : "Sin resultados en estas fechas"}>
              {periodo === "todas"
                ? <button type="button" onClick={() => setTexto("")} className={botonSecundario}>Borrar la búsqueda</button>
                : <button type="button" onClick={() => setPeriodo("todas")} className={botonSecundario}>Buscar en todas las fechas</button>}
            </Vacio>
          ) : (
            <Vacio icono={FileBadge} titulo={periodo === "todas" ? "Aún no se ha entregado ninguna certificación" : "Ninguna entrega en estas fechas"} />
          )}
        </>
      )}

      {abierta && (
        <FichaCertificacion
          certificacion={abierta}
          rol={rol}
          onAccion={(accion) => pedir(accion, [abierta])}
          onComentar={(comentario) => comentar(abierta.id, comentario)}
          onCerrar={() => setAbierta(null)}
        />
      )}
      {porHacer?.accion === "recibir" && (
        <DialogoRecibir
          certificaciones={porHacer.certificaciones}
          onConfirmar={() => recibir(porHacer.certificaciones)}
          onCerrar={() => setPorHacer(null)}
        />
      )}
      {porHacer && porHacer.accion !== "recibir" && (
        <PedirMotivo
          accion={porHacer.accion}
          certificacion={porHacer.certificaciones[0]}
          onConfirmar={conMotivo}
          onCerrar={() => setPorHacer(null)}
        />
      )}
    </div>
  );
}

const TEXTO_MOTIVO = {
  anular: { titulo: "Anular certificación", icono: Ban, boton: "Anular certificación", etiqueta: "Motivo de la anulación" },
  no_recibida: { titulo: "Marcar como no recibida", icono: FileX2, boton: "No recibida", etiqueta: "¿Por qué? Trabajo Social verá este motivo" },
} as const;

function PedirMotivo({ accion, certificacion: c, onConfirmar, onCerrar }: {
  accion: keyof typeof TEXTO_MOTIVO;
  certificacion: Certificacion;
  onConfirmar: (accion: keyof typeof TEXTO_MOTIVO, c: Certificacion, motivo: string) => Promise<void>;
  onCerrar: () => void;
}) {
  return (
    <DialogoMotivo {...TEXTO_MOTIVO[accion]} onConfirmar={(motivo) => onConfirmar(accion, c, motivo)} onCerrar={onCerrar}>
      <span className="font-semibold text-slate-900 dark:text-slate-100">{nombreCertificacion(c)}</span>
      {" · "}{c.paciente}, expediente {c.expediente}
    </DialogoMotivo>
  );
}
