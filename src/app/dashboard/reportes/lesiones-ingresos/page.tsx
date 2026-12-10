"use client";

import { useAuth } from "@/contexts/AuthContext";
import { soloConsultaIngresosLesion } from "@/lib/accesoComiteLesiones";
import IngresosPorLesion from "@/app/comite-lesiones/lesiones-ingresos/page";

// El admin ve el tamizaje de ingresos por lesión del comité desde Reportes. Es
// la misma vista, que para él se abre en solo consulta (sin revisar casos ni
// pedir avisos a los médicos).
export default function IngresosPorLesionReportePage() {
  const { profile, loading } = useAuth();

  if (loading || !profile) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="h-7 w-7 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
      </div>
    );
  }

  if (!soloConsultaIngresosLesion(profile)) {
    return (
      <div className="mx-auto max-w-3xl p-6">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          Esta vista es solo para el administrador.
        </div>
      </div>
    );
  }

  return <IngresosPorLesion />;
}
