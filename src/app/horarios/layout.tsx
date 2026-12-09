"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Hospital, LayoutPanelLeft } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Sidebar, type NavItem } from "@/components/Sidebar";
import { gestionaHorarios } from "@/lib/accesoHorarios";

// Planes de trabajo por área del hospital (Terapia Respiratoria, etc.).
//
// Solo el admin: son los turnos de otras personas, igual que los planes de
// ESDOMED (pedido del usuario, 2026-12-09). Cuando se creen usuarios para el
// personal de otras áreas, este guard es el punto a extender, y cada quien
// deberá recibir solo su fila, como en /api/esdomed/mi-horario.

export default function HorariosAreasLayout({ children }: { children: React.ReactNode }) {
  const { profile, loading } = useAuth();
  const router = useRouter();
  const permitido = gestionaHorarios(profile?.role);

  useEffect(() => {
    if (!loading && !permitido) router.replace(profile ? "/dashboard" : "/login");
  }, [loading, profile, permitido, router]);

  const navItems: NavItem[] = [
    { href: "/horarios", label: "Áreas", icon: Hospital, exact: true },
    { href: "/dashboard", label: "Volver al panel", icon: LayoutPanelLeft, group: "Otros" },
  ];

  return (
    <div className="flex h-screen bg-slate-50 dark:bg-[var(--color-institutional-dark)] overflow-hidden">
      <Sidebar navItems={navItems} roleLabel="Horarios por área" />
      <main className="flex-1 overflow-y-auto pt-mobile-bar md:pt-0 bg-slate-50 dark:bg-[var(--color-institutional-dark)]">
        {loading || !permitido ? (
          <div className="flex items-center justify-center h-full">
            <div className="w-7 h-7 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        ) : children}
      </main>
    </div>
  );
}
