"use client";

// Formato "CONTROL DE LICENCIA" de RRHH ya lleno para uno o varios permisos
// (A.1 con goce, A.2 sin goce, A.4 compensatorio). Lo abre el empleado desde
// Mis trámites y el admin desde Gestión de trámites. Solo imprime: no registra
// nada. Un permiso que salta días sin turno sale en un control por tramo de
// días seguidos (tramosLicencia.ts), con los días sacados del plan.
// Lecturas: 1 por trámite + 1 por empleado distinto + 1 por mes del plan que
// toquen los permisos de más de un turno.

import { Suspense, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { doc, getDoc } from "@/lib/firestoreMeter";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import type { PlanTrabajo, TramitePersonal, UserProfile } from "@/types";
import { filaDeUsuario } from "@/lib/esdomed/plan";
import { admiteControlLicencia, datosControlLicencia, type DatosControlLicencia } from "@/lib/tramites/controlLicencia";
import { periodosParaTramos, tramosDelPermiso } from "@/lib/tramites/tramosLicencia";
import { ControlLicenciaPrintLayout } from "@/components/tramites/ControlLicenciaPrintLayout";

// `useSearchParams` obliga a un límite de Suspense en el App Router.
export default function ControlLicenciaPage() {
  return (
    <Suspense fallback={<Pantalla><Cargando /></Pantalla>}>
      <ControlLicenciaVista />
    </Suspense>
  );
}

function Pantalla({ children }: { children: React.ReactNode }) {
  return <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-white p-6 dark:bg-slate-950">{children}</div>;
}

function Cargando() {
  return <div className="h-6 w-6 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />;
}

function ControlLicenciaVista() {
  const { profile, loading: authLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const ids = useMemo(() => [...new Set((searchParams.get("ids") ?? "").split(",").filter(Boolean))], [searchParams]);
  // El admin llega desde Gestión de trámites; el empleado, desde los suyos.
  const volver = searchParams.get("desde") === "gestion" ? "/dashboard/aprobacion-tramites" : "/dashboard/mis-tramites";

  const [licencias, setLicencias] = useState<DatosControlLicencia[] | null>(null);
  // Permisos que salieron partidos en tramos (para avisarlo arriba de la hoja).
  const [partidos, setPartidos] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile) return;
    let cancelado = false;
    (async () => {
      const tramites = (
        await Promise.all(
          ids.map((id) =>
            getDoc(doc(db, "tramites_personal", id))
              .then((s) => (s.exists() ? ({ id: s.id, ...s.data() } as TramitePersonal) : null))
              .catch(() => null),
          ),
        )
      ).filter((t): t is TramitePersonal => !!t && admiteControlLicencia(t));

      // Nombre y código salen del perfil del empleado (el admin imprime los de otros).
      const empleados = new Map<string, { uid: string; nombre: string; codigoMarcacion?: string }>();
      await Promise.all(
        [...new Set(tramites.map((t) => t.empleadoId))].map(async (uid) => {
          if (uid === profile.uid) {
            empleados.set(uid, profile);
            return;
          }
          const s = await getDoc(doc(db, "usuarios", uid)).catch(() => null);
          const u = s?.exists() ? (s.data() as UserProfile) : null;
          if (u) empleados.set(uid, { ...u, uid });
        }),
      );

      // Planes de los meses que tocan los permisos de varios turnos. Si uno no
      // se puede leer, ese permiso sale en un solo control, como antes.
      const planes = new Map<string, PlanTrabajo | null>();
      await Promise.all(
        [...new Set(tramites.flatMap(periodosParaTramos))].map(async (p) => {
          const s = await getDoc(doc(db, "planes_trabajo", p)).catch(() => null);
          planes.set(p, s?.exists() ? ({ id: s.id, ...s.data() } as PlanTrabajo) : null);
        }),
      );

      const hoy = new Date();
      let enTramos = 0;
      const datos = tramites.flatMap((t) => {
        const empleado = empleados.get(t.empleadoId) ?? { uid: t.empleadoId, nombre: t.empleadoNombre };
        const filas = Object.fromEntries(
          periodosParaTramos(t).map((p) => {
            const plan = planes.get(p);
            return [p, plan ? filaDeUsuario(plan, empleado) : undefined];
          }),
        );
        const tramos = tramosDelPermiso(t, filas);
        if (tramos) enTramos++;
        return datosControlLicencia(t, empleado, hoy, tramos);
      });
      if (!cancelado) {
        setPartidos(enTramos);
        setLicencias(datos);
      }
    })().catch((e) => {
      if (!cancelado) setError(`No se pudo armar el formato: ${e instanceof Error ? e.message : "error"}`);
    });
    return () => {
      cancelado = true;
    };
  }, [profile, ids]);

  if (error || (licencias && licencias.length === 0)) {
    return (
      <Pantalla>
        <p className="mb-3 max-w-md text-center text-sm text-slate-600 dark:text-slate-300">
          {error ?? "Este trámite no admite el formato: solo aplica a permisos con goce, sin goce o compensatorios, pendientes o aprobados."}
        </p>
        <button onClick={() => router.push(volver)} className="text-sm text-blue-600 hover:underline dark:text-blue-400">
          ← Volver
        </button>
      </Pantalla>
    );
  }
  if (authLoading || !profile || licencias === null) {
    return (
      <Pantalla>
        <Cargando />
      </Pantalla>
    );
  }

  return createPortal(
    <div className="formato-impresion fixed inset-0 z-[220] overflow-y-auto bg-slate-200 print:static print:inset-auto print:overflow-visible print:bg-white dark:bg-slate-950">
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white shadow-sm print:hidden dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <button
            onClick={() => router.push(volver)}
            className="flex items-center gap-1.5 text-sm text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
          >
            <ArrowLeft size={15} />
            Volver
          </button>
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-500"
          >
            <Printer size={14} />
            Imprimir / Guardar PDF
          </button>
        </div>
        <p className="mx-auto max-w-5xl px-4 pb-3 text-xs text-slate-500 dark:text-slate-400">
          {licencias.length === 1 ? "Un control" : `${licencias.length} controles, dos por hoja`}, cada uno con su copia para Recurso Humanos y para jefatura.
          {partidos > 0 && " El permiso salta días sin turno, así que va en un control por cada tramo de días seguidos; entre todos suman el tiempo aprobado."}{" "}
          Fírmalos, pide la firma de tu jefe inmediato y llévalos a RRHH.
        </p>
      </div>

      <div className="overflow-x-auto py-6 print:overflow-visible print:py-0">
        <div className="mx-auto w-fit print:w-auto">
          <ControlLicenciaPrintLayout licencias={licencias} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
