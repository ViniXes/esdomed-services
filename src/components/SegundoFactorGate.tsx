"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { RUTA_MI_PERFIL } from "@/lib/cuenta";
import { RUTA_2FA_OBLIGATORIA, exige2FA, tiene2FA } from "@/lib/segundoFactor";

// Verificación en 2 pasos obligatoria por rol (fases siguientes). Se monta una
// sola vez dentro del AuthProvider, como TerminosGate, y cubre todos los
// portales: si el rol de la persona está en ROLES_QUE_EXIGEN_2FA y aún no la
// activó, la manda a Mi perfil (sección Verificación en 2 pasos). Con la lista
// vacía (fase 1) no hace nada.
export function SegundoFactorGate() {
  const { user, profile, loading } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  const debeActivar =
    !loading &&
    !!user &&
    !user.isAnonymous &&
    exige2FA(profile) &&
    !tiene2FA(user) &&
    pathname !== "/login" &&
    !pathname.startsWith(RUTA_MI_PERFIL);

  useEffect(() => {
    if (debeActivar) router.replace(RUTA_2FA_OBLIGATORIA);
  }, [debeActivar, router]);

  return null;
}
