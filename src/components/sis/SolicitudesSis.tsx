"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, UserPlus } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useNotificaciones } from "@/contexts/NotificacionesContext";
import { consultaSis, gestionaSis } from "@/lib/accesoSis";
import { BandejaReposicionesSis } from "./BandejaReposicionesSis";
import { BandejaUsuariosSis } from "./BandejaUsuariosSis";
import { Hero, MarcaHero, PestanasHero } from "./ui";

// Solicitudes SIS: los usuarios que se piden y, para quien gestiona el SIS, las
// reposiciones de usuario de los médicos. DIMES consulta los usuarios, sin editar.

type Bandeja = "usuarios" | "reposiciones";

export function SolicitudesSis() {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const { pendientes } = useNotificaciones();
  const [bandeja, setBandeja] = useState<Bandeja>("usuarios");

  const rol = profile?.role;
  const puedeEntrar = consultaSis(rol);
  const gestiona = gestionaSis(rol);

  useEffect(() => {
    if (!loading && !puedeEntrar) router.replace("/dashboard");
  }, [loading, puedeEntrar, router]);

  if (loading || !puedeEntrar) return null;

  // El globo del menú suma las dos bandejas; aquí va cada una con lo suyo.
  const reposiciones = pendientes.reposicionesSis;
  const usuarios = Math.max(0, pendientes.solicitudesSis - reposiciones);

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 md:p-6">
      <Hero
        icono={UserPlus}
        titulo="Solicitudes SIS"
        pie={gestiona ? (
          <PestanasHero<Bandeja>
            etiqueta="Tipo de solicitud"
            valor={bandeja}
            onChange={setBandeja}
            opciones={[
              { id: "usuarios", label: "Usuarios SIS", n: usuarios },
              { id: "reposiciones", label: "Reposiciones de usuario", n: reposiciones },
            ]}
          />
        ) : undefined}
      >
        {!gestiona && <MarcaHero icono={Eye}>Solo consulta</MarcaHero>}
      </Hero>

      {gestiona && bandeja === "reposiciones" ? <BandejaReposicionesSis /> : <BandejaUsuariosSis gestiona={gestiona} />}
    </div>
  );
}
