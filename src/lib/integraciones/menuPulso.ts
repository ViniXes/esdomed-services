// Menú de services de UNA persona, tal como se lo arma services, para que PULSO
// lo pinte en su propio menú lateral (pedido del usuario, 2026-12-10: «desde
// PULSO quiero manejar services»). Sale de los mismos registros de navegación
// que usa el Sidebar, así PULSO respeta lo que cada rol puede ver.

import type { UserProfile } from "@/types";
import type { Pendientes } from "@/contexts/NotificacionesContext";
import type { NavItem } from "@/components/Sidebar";
import { navItemsEsdomed } from "@/lib/navEsdomed";
import { navItemsMedico } from "@/lib/navMedico";
import { navItemsPsicologia } from "@/lib/navPsicologia";
import { navItemsTrabajoSocial } from "@/lib/navTrabajoSocial";
import { navItemsConsultaExterna } from "@/lib/navConsultaExterna";
import { gestionaHorarios, tieneHorarioPropio } from "@/lib/accesoHorarios";

export type EntradaMenuPulso = { href: string; label: string; seccion: string };

const SIN_PENDIENTES: Pendientes = {
  fallecidos: 0,
  traslados: 0,
  trasladosExternos: 0,
  altas: 0,
  incapacidades: 0,
  anexo5: 0,
  impresiones: 0,
  recepciones: 0,
  conapina: 0,
  solicitudesLesion: 0,
  reposiciones: 0,
  solicitudesSis: 0,
  certificacionesRnpn: 0,
  reposicionesSis: 0,
  cuidadosCriticosEliminacion: 0,
  simmowReportes: 0,
  total: 0,
};

const ROLES_CE = new Set(["consulta_externa", "agenda_ce", "trabajo_social_ce"]);
const ROLES_SIN_DASHBOARD = new Set([
  "medico",
  "psicologia",
  "comite_lesiones",
  "enfermeria",
  "rrhh",
  "transporte",
  "motorista",
  "isbm_tecnico",
  "isbm_supervisor",
  "isbm_jefe",
  "pantalla_ce",
  "mensajes_ce",
]);

function aEntradas(items: NavItem[], seccionInicial: string): EntradaMenuPulso[] {
  return items.map((i) => ({ href: i.href, label: i.label, seccion: i.group || seccionInicial }));
}

export function menuParaPulso(profile: UserProfile): EntradaMenuPulso[] {
  const rol = profile.role as string;
  let principal: EntradaMenuPulso[] = [];
  if (rol === "medico") principal = aEntradas(navItemsMedico(profile, SIN_PENDIENTES), "Inicio");
  else if (rol === "psicologia") principal = aEntradas(navItemsPsicologia(profile, SIN_PENDIENTES), "Inicio");
  else if (rol === "trabajo_social") principal = aEntradas(navItemsTrabajoSocial(profile, SIN_PENDIENTES), "Inicio");
  else if (!ROLES_CE.has(rol) && !ROLES_SIN_DASHBOARD.has(rol))
    principal = aEntradas(navItemsEsdomed(profile, SIN_PENDIENTES), "Inicio");

  const todo = [...principal];
  // Subsistemas: con el menú de services oculto, sus pantallas van aquí.
  const ceLink = todo.some((e) => e.href.startsWith("/consulta-externa"));
  if (ROLES_CE.has(rol) || ceLink) {
    todo.push(
      ...navItemsConsultaExterna(profile)
        .filter((i) => !i.href.startsWith("/esdomed-horarios"))
        .map((i) => ({ href: i.href, label: i.label, seccion: `Consulta Externa${i.group ? ` · ${i.group}` : ""}` })),
    );
  }
  if (tieneHorarioPropio(profile.role)) {
    const s = "Mi horario";
    todo.push({ href: "/esdomed-horarios", label: "Inicio de Mi horario", seccion: s });
    todo.push({ href: "/esdomed-horarios/mi-horario", label: "Mi horario", seccion: s });
    if (gestionaHorarios(profile.role)) {
      todo.push({ href: "/esdomed-horarios/mi-grupo", label: "Mi grupo", seccion: s });
      todo.push({ href: "/esdomed-horarios/por-dia", label: "Personal por día", seccion: s });
      todo.push({ href: "/esdomed-horarios/planes", label: "Planes de trabajo", seccion: s });
      todo.push({ href: "/esdomed-horarios/vacaciones", label: "Vacaciones", seccion: s });
    }
  }
  // Las entradas que solo abren un subsistema sobran: sus pantallas ya están arriba.
  const vistos = new Set<string>();
  return todo.filter((e) => {
    if (vistos.has(e.href)) return false;
    vistos.add(e.href);
    return true;
  });
}
