import {
  Activity, Ambulance, ArrowRightLeft, Bandage, BarChart3, BedDouble, Briefcase, Building2, CalendarCheck2, CalendarClock,
  CalendarRange, ChartPie, ClipboardCheck, ClipboardList, ClipboardPen, Contact,
  DoorOpen, FileBadge, FileClock, FileCode2, FileInput, FileSearch, FileText, FingerprintPattern, FolderOpen, HandHeart, HeartPulse,
  History, LayoutDashboard, LayoutGrid, ListChecks, LogIn, Merge, NotebookPen, Phone, PhoneCall, Printer, Radar,
  SearchCheck, Send, Settings, ShieldAlert, ShieldCheck, Siren, Stethoscope, Syringe, Table2, TrendingUp,
  UserCheck, UserCog, UserPlus, Users, UserSearch, UsersRound, UserX,
} from "lucide-react";
import type { NavItem } from "@/components/Sidebar";
import type { Pendientes } from "@/contexts/NotificacionesContext";
import type { UserProfile } from "@/types";
import { construirMenu, type SeccionNav } from "@/lib/navRegistro";
import { soloConsultaIngresosLesion } from "@/lib/accesoComiteLesiones";
import { esJefeCuidadosCriticos, puedeVerModuloCuidadosCriticos } from "@/lib/accesoCuidadosCriticos";
import { esPersonalPlan } from "@/lib/esdomed/plan";
import { entraConsultaExterna } from "@/lib/accesoConsultaExterna";
import { gestionaHorarios } from "@/lib/accesoHorarios";
import { RUTA_BAJAS_SIS, RUTA_SOLICITUDES_SIS, gestionaSis } from "@/lib/accesoSis";
import { RUTA_CERTIFICACIONES } from "@/lib/accesoCertificacionesRnpn";
import { RUTA_UNIFICACIONES } from "@/lib/accesoUnificaciones";

type Perfil = UserProfile | null | undefined;

// ── Quién ve qué (mismas reglas que tenía el layout de /dashboard) ──
// El auxiliar administrativo ESDOMED comparte los permisos operativos de ESDOMED.
const esEsdomed = (p: Perfil) => p?.role === "esdomed" || p?.role === "asistente_esdomed";
const esAdmin = (p: Perfil) => p?.role === "admin";
const esdomedOAdmin = (p: Perfil) => esEsdomed(p) || esAdmin(p);
// SIMMOW: esdomed puntual, asistente administrativo (por si genera un alta con
// la herramienta) y admin.
const veSimmow = (p: Perfil) => p?.role === "esdomed" || p?.role === "asistente_esdomed" || esAdmin(p);
// Configuración y auditoría: superusuario + auxiliar administrativo.
const adminOAsistente = (p: Perfil) => esAdmin(p) || p?.role === "asistente_esdomed";
// Horarios de otras personas y Gestión de trámites: solo el admin, por `lib/accesoHorarios`.
const veHorariosDeTodos = (p: Perfil) => gestionaHorarios(p?.role);
// Lo del SIS (solicitudes de usuario y bajas): los mismos dos roles, por `lib/accesoSis`.
const gestionaElSis = (p: Perfil) => gestionaSis(p?.role);
// Personal con fila en el plan (ESDOMED, auxiliar, o admin con código de marcación).
const esPersonalDelPlan = (p: Perfil) => esPersonalPlan(p?.role ?? "", p?.codigoMarcacion);

// Menú de ESDOMED y admin por tarea, en acordeón como los portales de área.
// Pacientes va primero (pedido del usuario); luego las bandejas (lo que llega
// de los médicos y demás áreas).
// Nota: las entradas sin predicado (Traslados, Traslado a otro hospital,
// Fallecidos, Impresiones) también las ve el jefe UCI/UCIN que entra al
// dashboard, igual que antes de pasar al registro.
const MENU_ESDOMED: SeccionNav[] = [
  {
    entradas: [
      { href: "/dashboard", label: "Inicio", icon: LayoutDashboard, exact: true, visibleSi: p => !esJefeCuidadosCriticos(p) },
    ],
  },
  {
    titulo: "Pacientes",
    icon: Contact,
    visibleSi: esdomedOAdmin,
    entradas: [
      { href: "/dashboard/buscar-paciente", label: "Buscar paciente", icon: UserSearch },
      { href: "/dashboard/control-ingresos", label: "Control de ingresos", icon: FileInput },
      { href: "/dashboard/pacientes", label: "Pacientes", icon: BedDouble },
      { href: "/dashboard/hospital-dia", label: "Hospital Día", icon: Syringe },
      // Dos expedientes de un mismo paciente que se unificaron en el SIS: reporte y listado.
      { href: RUTA_UNIFICACIONES, label: "Unificación de expedientes", icon: Merge },
      // Subsistema con menú propio (turnero de llamados); en construcción, solo admin, asistente_esdomed y USUARIOS_ESDOMED_CE.
      { href: "/consulta-externa", label: "Consulta Externa", icon: CalendarCheck2, visibleSi: entraConsultaExterna },
      { href: "/dashboard/busqueda-telefono", label: "Búsqueda de teléfono", icon: Phone, visibleSi: esAdmin },
    ],
  },
  {
    titulo: "Solicitudes y avisos",
    icon: Send,
    entradas: [
      { href: "/dashboard/traslados", label: "Traslados", icon: ArrowRightLeft, globo: "traslados" },
      { href: "/dashboard/traslados-externos", label: "Traslado a otro hospital", icon: Building2, globo: "trasladosExternos" },
      { href: "/dashboard/fallecidos", label: "Fallecidos", icon: HeartPulse, tone: "rose", globo: "fallecidos" },
      // Las entrega Trabajo Social y ESDOMED las archiva. No son solo de fallecidos.
      { href: RUTA_CERTIFICACIONES, label: "Certificaciones RNPN", icon: FileBadge, globo: "certificacionesRnpn", visibleSi: esdomedOAdmin },
      { href: "/dashboard/altas-vivos", label: "Verificación de Altas", icon: LogIn, globo: "altas", visibleSi: esdomedOAdmin },
      // Consulta de solo lectura: sin globo (ESDOMED no recibe los casos, los recibe el comité).
      { href: "/dashboard/conapina-fgr", label: "Avisos CONAPINA / FGR", icon: ShieldAlert, visibleSi: esdomedOAdmin },
    ],
  },
  {
    titulo: "Documentos",
    icon: FolderOpen,
    entradas: [
      { href: "/dashboard/impresiones", label: "Impresiones", icon: Printer, globo: "impresiones" },
      { href: "/dashboard/incapacidades", label: "Incapacidades", icon: FileText, globo: "incapacidades", visibleSi: esdomedOAdmin },
      // Reporte: cuántas se emitieron por área en un rango de fechas de emisión.
      { href: "/dashboard/incapacidades/por-area", label: "Incapacidades por área", icon: BarChart3, visibleSi: esdomedOAdmin },
      // Constancias de egresos anteriores a la app, cargadas del FIEH y asignadas a un médico.
      { href: "/dashboard/incapacidades/reposicion", label: "Reposición de incapacidad", icon: FileClock, visibleSi: esdomedOAdmin },
      { href: "/dashboard/anexo5", label: "Anexo 5", icon: ClipboardList, globo: "anexo5", visibleSi: esdomedOAdmin },
      { href: "/dashboard/simmow", label: "SIMMOW", icon: FileCode2, globo: "simmowReportes", visibleSi: veSimmow },
    ],
  },
  {
    titulo: "Emergencia",
    icon: Siren,
    visibleSi: esdomedOAdmin,
    entradas: [
      { href: "/dashboard/emergencia", label: "Atendidos en emergencia", icon: Ambulance },
      { href: "/dashboard/emergencia/egresos", label: "Egresos de emergencia", icon: DoorOpen },
    ],
  },
  {
    titulo: "Cuidados críticos",
    icon: Activity,
    visibleSi: puedeVerModuloCuidadosCriticos,
    entradas: [
      { href: "/dashboard/cuidados-criticos/registro", label: "Registro UCI / UCIN", icon: ClipboardPen },
      // Globo: solicitudes de eliminación de fichas (lo resuelve el admin).
      { href: "/dashboard/cuidados-criticos", label: "Matriz UCI / UCIN", icon: LayoutGrid, globo: "cuidadosCriticosEliminacion" },
      { href: "/dashboard/cuidados-criticos/indicadores", label: "Indicadores UCI / UCIN", icon: BarChart3 },
    ],
  },
  {
    // El admin ve las vistas de gestiones (el menú de TS propiamente dicho vive
    // en navTrabajoSocial).
    titulo: "Trabajo Social",
    icon: HandHeart,
    visibleSi: esAdmin,
    entradas: [
      { href: "/dashboard/gestiones/asignaciones", label: "Asignaciones", icon: UserCheck },
      { href: "/dashboard/gestiones/rastreo", label: "Rastreo", icon: Radar },
      { href: "/dashboard/gestiones/seguimiento", label: "Seguimiento", icon: ListChecks },
      { href: "/dashboard/gestiones", label: "Registro de gestiones", icon: NotebookPen },
      { href: "/dashboard/gestiones/productividad", label: "Productividad de TS", icon: BarChart3 },
      { href: "/dashboard/gestiones/bitacora", label: "Bitácora del paciente", icon: FileClock },
    ],
  },
  {
    titulo: "Reportes",
    icon: ChartPie,
    visibleSi: esdomedOAdmin,
    entradas: [
      // Deshabilitada (2026-11-12): no se usa y gastaba lecturas al abrirse. Para
      // reactivarla, descomentar esta línea y poner HABILITADA = true en su página.
      // { href: "/dashboard/reportes", label: "Reportería de egresos", icon: ChartColumn },
      { href: "/dashboard/reportes/tabuladores", label: "Tabuladores", icon: Table2 },
      { href: "/dashboard/reportes/tablas-totales", label: "Tablas totales", icon: LayoutGrid },
      { href: "/dashboard/reportes/ocupacion-camas", label: "Ocupación de camas", icon: BedDouble },
      { href: "/dashboard/reportes/traslados", label: "Traslados de cama", icon: ArrowRightLeft },
      // Datos mensuales de UCI / UCIN para copiar a la hoja de indicadores en Drive.
      { href: "/dashboard/reportes/matriz-uci", label: "Matriz UCI para Drive", icon: Activity, visibleSi: esAdmin },
      // Tamizaje del Comité de Lesiones, en solo consulta.
      { href: "/dashboard/reportes/lesiones-ingresos", label: "Ingresos por lesión", icon: Bandage, visibleSi: soloConsultaIngresosLesion },
      { href: "/dashboard/productividad/esdomed", label: "Productividad", icon: TrendingUp },
    ],
  },
  {
    titulo: "Mi área",
    icon: Briefcase,
    visibleSi: esdomedOAdmin,
    entradas: [
      { href: "/esdomed-horarios/mi-horario", label: "Mi horario", icon: CalendarClock },
      { href: "/dashboard/personal", label: "Personal de trabajo", icon: UsersRound },
      { href: "/horarios", label: "Horarios por área", icon: CalendarRange, visibleSi: veHorariosDeTodos },
      { href: "/dashboard/mis-tramites", label: "Trámites de Personal", icon: ClipboardList },
      // Sus descuentos del reloj marcador, de los meses que el admin publicó.
      { href: "/dashboard/mis-marcaciones", label: "Mis marcaciones", icon: FingerprintPattern, visibleSi: esPersonalDelPlan },
      { href: "/dashboard/directorio-extensiones", label: "Directorio de extensiones", icon: PhoneCall },
    ],
  },
  {
    // Usuarios del SIS: los que se piden (solicitudes y reposiciones de firma) y
    // los que se deshabilitan. Salió de Administración, que ya pasaba de seis entradas.
    titulo: "SIS",
    icon: UserCog,
    visibleSi: gestionaElSis,
    entradas: [
      { href: RUTA_SOLICITUDES_SIS, label: "Solicitudes SIS", icon: UserPlus, globo: "solicitudesSis" },
      { href: RUTA_BAJAS_SIS, label: "Usuarios SIS deshabilitados", icon: UserX },
    ],
  },
  {
    titulo: "Administración",
    icon: ShieldCheck,
    visibleSi: adminOAsistente,
    entradas: [
      { href: "/dashboard/usuarios", label: "Usuarios", icon: Users, visibleSi: esAdmin },
      { href: "/dashboard/registros-medicos", label: "Registros de médicos", icon: Stethoscope, visibleSi: esAdmin },
      { href: "/dashboard/aprobacion-tramites", label: "Gestión de Trámites", icon: ClipboardCheck, visibleSi: veHorariosDeTodos },
      { href: "/dashboard/inconsistencias-marcacion", label: "Inconsistencias de marcación", icon: FingerprintPattern, visibleSi: esAdmin },
      // Evaluación del desempeño (formulario MINSAL): solo el superusuario.
      { href: "/dashboard/evaluacion-desempeno", label: "Evaluación de personal", icon: ClipboardPen, visibleSi: esAdmin },
      // Catálogo de servicios y camas: admin y asistente administrativo.
      { href: "/dashboard/configuracion/servicios", label: "Configuración", icon: Settings, visibleSi: adminOAsistente },
    ],
  },
  {
    // Trazabilidad: quién buscó y consultó qué paciente (admin + asistente administrativo).
    titulo: "Auditoría",
    icon: History,
    visibleSi: adminOAsistente,
    entradas: [
      { href: "/dashboard/historial-busquedas", label: "Historial de búsquedas", icon: SearchCheck },
      { href: "/dashboard/historial-consultas", label: "Historial de consultas", icon: FileSearch },
    ],
  },
];

// DIMES: su Inicio y lo que consulta del SIS, sin grupos (son cuatro entradas).
const MENU_DIMES: SeccionNav[] = [
  {
    entradas: [
      { href: "/dashboard", label: "Inicio", icon: LayoutDashboard, exact: true },
      { href: RUTA_SOLICITUDES_SIS, label: "Solicitudes SIS", icon: UserPlus, globo: "solicitudesSis" },
      { href: RUTA_BAJAS_SIS, label: "Usuarios SIS deshabilitados", icon: UserX },
      { href: RUTA_UNIFICACIONES, label: "Unificación de expedientes", icon: Merge },
    ],
  },
];

/**
 * DIMES solo abre las rutas de su menú: el layout devuelve cualquier otra a su
 * Inicio. Sale del mismo registro, así el menú y el veto no se desalinean.
 */
export function rutaPermitidaDimes(pathname: string): boolean {
  return MENU_DIMES.some(s => s.entradas.some(e => pathname === e.href || (!e.exact && pathname.startsWith(e.href + "/"))));
}

// Menú del dashboard para ESDOMED, admin, DIMES y el jefe UCI/UCIN. Trabajo
// Social tiene el suyo en navTrabajoSocial.
export function navItemsEsdomed(profile: Perfil, pendientes: Pendientes): NavItem[] {
  return construirMenu(profile?.role === "medico_licenciado_dimes" ? MENU_DIMES : MENU_ESDOMED, profile, pendientes);
}
