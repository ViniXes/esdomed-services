"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarClock, CalendarDays, CalendarPlus, CalendarSearch, LayoutDashboard, LayoutPanelLeft, Plane, UsersRound } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Sidebar, type NavItem } from "@/components/Sidebar";
import { gestionaHorarios, tieneHorarioPropio } from "@/lib/accesoHorarios";

// Solo el admin ve los horarios de otras personas (pedido del usuario,
// 2026-12-09). El personal ESDOMED, el asistente administrativo y agenda_ce
// (Consulta Externa) tienen Inicio y Mi horario, con lo suyo y nada más; una
// pantalla nueva aquí queda vetada para ellos hasta que se agregue a esta lista.
const RUTAS_DE_TODOS = ["/esdomed-horarios", "/esdomed-horarios/mi-horario"];

export default function EsdomedHorariosLayout({ children }: { children: React.ReactNode }) {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const esAgendaCE = profile?.role === "agenda_ce";
  const puedePlanificar = gestionaHorarios(profile?.role);
  const rutaVetada = !!profile && (!tieneHorarioPropio(profile.role)
    || (!puedePlanificar && !RUTAS_DE_TODOS.includes((pathname ?? "").replace(/\/+$/, ""))));

  useEffect(() => {
    if (!loading && (!profile || !tieneHorarioPropio(profile.role))) {
      router.replace("/login");
    } else if (!loading && rutaVetada) {
      router.replace("/esdomed-horarios/mi-horario");
    }
  }, [loading, profile, router, rutaVetada]);
  // ESDOMED, auxiliar administrativo y admin tienen su panel principal en /dashboard.
  const tienePanel = profile?.role === "esdomed" || profile?.role === "asistente_esdomed" || profile?.role === "admin";

  const navItems: NavItem[] = [
    { href: "/esdomed-horarios", label: "Inicio", icon: LayoutDashboard, exact: true },
    { href: "/esdomed-horarios/mi-horario", label: "Mi horario", icon: CalendarClock },
    ...(puedePlanificar
      ? [
          { href: "/esdomed-horarios/mi-grupo", label: "Mi grupo", icon: UsersRound },
          // Quién viene un día cualquiera, por grupo: lo mismo que Mi grupo, visto por día.
          { href: "/esdomed-horarios/por-dia", label: "Personal por día", icon: CalendarSearch },
          { href: "/esdomed-horarios/planes", label: "Planes de trabajo", icon: CalendarDays },
          { href: "/esdomed-horarios/vacaciones", label: "Vacaciones", icon: Plane },
        ]
      : []),
    ...(tienePanel
      ? [{ href: "/dashboard", label: "Volver al panel", icon: LayoutPanelLeft, group: "Otros" }]
      : []),
    ...(esAgendaCE
      ? [{ href: "/consulta-externa/citas-2027", label: "Volver a Citas 2027", icon: CalendarPlus, group: "Otros" }]
      : []),
  ];

  const roleLabel = puedePlanificar ? "Horarios ESDOMED" : "Mi horario";

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-[var(--color-institutional-dark)] overflow-hidden">
      <Sidebar navItems={navItems} roleLabel={roleLabel} />
      <main className="flex-1 overflow-y-auto pt-mobile-bar md:pt-0 bg-slate-50 dark:bg-[var(--color-institutional-dark)]">
        {loading || !profile || rutaVetada ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-7 h-7 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : children}
      </main>
    </div>
  );
}
