"use client";

import { Suspense } from "react";
import { PersonalPorDia } from "@/components/esdomed-horarios/PersonalPorDia";

// `useSearchParams` (la fecha va en la dirección) obliga a un límite de Suspense.
export default function PersonalPorDiaPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-slate-400">Cargando…</p>}>
      <PersonalPorDia />
    </Suspense>
  );
}
