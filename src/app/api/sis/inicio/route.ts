import { NextRequest, NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { RECIENTES_EN_INICIO_SIS, type InicioSis, type SolicitudInicioSis } from "@/lib/inicioSis";
import { COLECCION_SOLICITUDES_SIS } from "@/lib/solicitudesSisResumen";
import { CARGOS_USUARIO_SIS, type EstadoSolicitudSis } from "@/lib/solicitudesUsuarioSis";
import { COLECCION_BAJAS_SIS } from "@/lib/usuariosSisDeshabilitados";
import { aBajaSis, quienLlamaSis } from "@/lib/usuariosSisDeshabilitadosServidor";

// GET — lo que muestra el Inicio de DIMES: cuántos usuarios del SIS están
// deshabilitados y lo último que entró (solicitudes y bajas). Cuesta lo mismo
// haya 10 o 1,000 registros: un conteo por agregación y dos listas cortas.

const ESTADOS = new Set<EstadoSolicitudSis>(["pendiente", "en_proceso", "creado", "rechazado"]);

function texto(valor: unknown, max: number) {
  return String(valor ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function fechaIso(valor: unknown) {
  return (valor as { toDate?: () => Date } | undefined)?.toDate?.().toISOString() ?? null;
}

function aSolicitud(doc: FirebaseFirestore.QueryDocumentSnapshot): SolicitudInicioSis {
  const d = doc.data();
  const estado = String(d.estado ?? "") as EstadoSolicitudSis;
  return {
    id: doc.id,
    nombre: texto(d.nombre, 120),
    tipoUsuario: texto(d.otroCargo, 80) || CARGOS_USUARIO_SIS.find((c) => c.value === d.cargo)?.label || texto(d.cargo, 80),
    servicio: texto(d.servicio, 160),
    estado: ESTADOS.has(estado) ? estado : "pendiente",
    creadoEn: fechaIso(d.creadoEn),
  };
}

export async function GET(req: NextRequest) {
  const quien = await quienLlamaSis(req);
  if (!quien) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const bajas = adminDb.collection(COLECCION_BAJAS_SIS);
  const [vigentes, ultimasBajas, ultimasSolicitudes] = await Promise.all([
    bajas.where("estado", "==", "vigente").count().get(),
    // Se pide el doble por si entre las últimas hay anuladas, que aquí no se muestran.
    bajas.orderBy("reportadoEn", "desc").limit(RECIENTES_EN_INICIO_SIS * 2).get(),
    adminDb.collection(COLECCION_SOLICITUDES_SIS).orderBy("creadoEn", "desc").limit(RECIENTES_EN_INICIO_SIS).get(),
  ]);

  const inicio: InicioSis = {
    bajasVigentes: vigentes.data().count,
    ultimasBajas: ultimasBajas.docs.map(aBajaSis).filter((b) => b.estado === "vigente").slice(0, RECIENTES_EN_INICIO_SIS),
    ultimasSolicitudes: ultimasSolicitudes.docs.map(aSolicitud),
  };
  return NextResponse.json(inicio, { headers: { "Cache-Control": "private, no-store" } });
}
