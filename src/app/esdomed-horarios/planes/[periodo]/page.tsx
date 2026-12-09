"use client";

import { Fragment, useCallback, useEffect, useMemo, useState, useRef } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
} from "@/lib/firestoreMeter";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import type { FilaPlanTrabajo, PlanTrabajo, QuitadoPlanTrabajo, UserProfile, VacacionProgramada } from "@/types";
import {
  contarMarca,
  esMarcaEspecial,
  getHorario,
  totalHorasFila,
} from "@/lib/esdomed/horarios";
import {
  diasDelMesArray,
  inicialesDeMes,
  labelPeriodo,
  parsePeriodo,
  formatPeriodo,
  sincronizarFilas,
  compararFilasPlan,
  prepararFilasNuevoPeriodo,
  copiarFilasMesAnterior,
  casillasSugeridasPlan,
  validarAsignacionPlan,
  validarReglasFilasPlan,
  autocompletarAdministrativoSiCorresponde,
  GRUPOS_ESDOMED,
  COLOR_GRUPO,
} from "@/lib/esdomed/plan";
import {
  configPersonalPlan,
  esAdministrativoPlan,
  normalizarCodigoMarcacion,
  normalizarMetadatosFilaPlan,
} from "@/lib/esdomed/catalogo-plan";
import {
  aplicarPermisosAprobados,
  cargarPermisosAprobadosDelPeriodo,
  permisoDelDia,
} from "@/lib/esdomed/permisos-plan";
import { esDiaNoLaboralAdministrativo } from "@/lib/esdomed/calendario-plan";
import { horasProgramadas, textoNumeroHoras } from "@/lib/esdomed/horasProgramadas";
import {
  cargarProgramacionVacaciones,
  describirCambiosVacaciones,
  mesSincronizable,
  sincronizarVacacionesEnFilas,
} from "@/lib/esdomed/vacaciones";
import { CeldaPicker } from "@/components/esdomed-horarios/CeldaPicker";
import { exportarPlanExcel, type TipoPlan } from "@/lib/esdomed/exportar-plan";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  UserMinus,
  Users,
  XCircle,
  AlertTriangle,
} from "lucide-react";

type RosterUser = Pick<UserProfile, "uid" | "nombre" | "codigoMarcacion" | "puesto" | "role">;

// Personal ESDOMED dado de baja (UserProfile.activo === false). No entra al
// roster, pero sus filas ya guardadas se conservan y se etiquetan en el editor.
interface BajaRoster {
  uid: string;
  codigoMarcacion: string;
  fecha: string; // "YYYY-MM-DD"
}

interface BorradorPlanLocal {
  periodo: string;
  actualizadoEn: number;
  // Versión guardada (ms de actualizadoEn) sobre la que se hicieron estos
  // cambios. Si otro usuario guarda después, el borrador queda obsoleto y no
  // debe pisar lo guardado. Ausente en borradores anteriores a este campo.
  versionBase?: number;
  filas: FilaPlanTrabajo[];
  numeroHoras: string;
  metaHorasAdmin: number | "";
  metaHorasOperativas: number | "";
  quitados?: QuitadoPlanTrabajo[];
}

function parsearBloqueCodigos(texto: string): string[][] {
  const lineas = texto.replace(/\r/g, "").split("\n");
  while (lineas.length > 1 && lineas[lineas.length - 1] === "") lineas.pop();
  return lineas.map((linea) => {
    if (linea.includes("\t")) return linea.split("\t");
    const limpia = linea.trim();
    return limpia ? limpia.split(/[\s,;]+/) : [""];
  });
}

/** Versión del plan guardado: ms de su última actualización (0 si no existe). */
/**
 * Quitados que siguen fuera del plan. Si se deshizo un "Quitar de este mes"
 * (la fila volvió), la persona deja de contar como quitada.
 */
function quitadosVigentes(quitados: QuitadoPlanTrabajo[], filas: FilaPlanTrabajo[]): QuitadoPlanTrabajo[] {
  const enPlan = new Set(filas.map((f) => f.uid).filter(Boolean));
  return quitados.filter((q) => !enPlan.has(q.uid));
}

function versionPlan(plan: Partial<PlanTrabajo> | null | undefined): number {
  const fecha = (plan?.actualizadoEn ?? plan?.creadoEn) as unknown;
  if (fecha instanceof Date) return fecha.getTime();
  if (fecha && typeof (fecha as { toMillis?: unknown }).toMillis === "function") {
    return (fecha as { toMillis: () => number }).toMillis();
  }
  return 0;
}

/** Meta guardada en un borrador local: solo cuenta si es un número (vacía no pisa la programada). */
function metaDelBorrador(valor: number | "" | undefined, base: number | ""): number | "" {
  return typeof valor === "number" ? valor : base;
}

function fechaHoraCorta(ms: number): string {
  return new Date(ms).toLocaleString("es-SV", { dateStyle: "medium", timeStyle: "short" });
}

export default function EditorPlanPage() {
  const params = useParams();
  const periodo = String(params.periodo);
  const { anio, mes } = parsePeriodo(periodo);
  const { profile } = useAuth();

  const dias = useMemo(() => diasDelMesArray(anio, mes), [anio, mes]);
  const iniciales = useMemo(() => inicialesDeMes(anio, mes), [anio, mes]);
  // Programación oficial de RRHH para este mes (null si aún no hay del año).
  const programadas = useMemo(() => horasProgramadas(anio, mes), [anio, mes]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [guardado, setGuardado] = useState(false);
  const [filas, setFilas] = useState<FilaPlanTrabajo[]>([]);
  const [numeroHoras, setNumeroHoras] = useState("");
  const [metaHorasAdmin, setMetaHorasAdmin] = useState<number | "">("");
  const [metaHorasOperativas, setMetaHorasOperativas] = useState<number | "">("");
  const [creadoMeta, setCreadoMeta] = useState<Pick<PlanTrabajo, "creadoEn" | "creadoPorId" | "creadoPorNombre"> | null>(null);
  const [prevPlanData, setPrevPlanData] = useState<PlanTrabajo | null>(null);
  // Roster vigente y dados de baja de la última carga (para etiquetar filas
  // cuya persona ya no está vigente y ofrecer "Quitar del plan").
  const [rosterVigente, setRosterVigente] = useState<RosterUser[]>([]);
  const [bajas, setBajas] = useState<BajaRoster[]>([]);
  // Personas del roster quitadas a mano de este mes (no vuelven al sincronizar).
  const [quitados, setQuitados] = useState<QuitadoPlanTrabajo[]>([]);
  const [picker, setPicker] = useState<{ filaIdx: number; diaIdx: number } | null>(null);
  const [modalState, setModalState] = useState<{ tipo: "exito"|"error"|"alerta"; titulo: string; mensaje: string } | null>(null);
  const [confirmState, setConfirmState] = useState<{ tipo: "peligro"|"alerta"; titulo: string; mensaje: string; avisos?: string[]; textoConfirmar: string; onConfirm: () => void; textoCancelar?: string; onCancel?: () => void } | null>(null);
  // Sube para volver a cargar el plan desde Firestore (descartar cambios locales).
  const [recarga, setRecarga] = useState(0);
  const dragRef = useRef<{
    filaIdx: number;
    diaIdxOrigen: number;
    valor: string;
    isDragging: boolean;
    cellsDragged: number;
    undoGuardado: boolean;
    soloCasillasSugeridas: boolean;
  } | null>(null);
  const filasRef = useRef<FilaPlanTrabajo[]>([]);
  const undoRef = useRef<FilaPlanTrabajo[][]>([]);
  const inicializadoRef = useRef(false);
  // Versión guardada sobre la que está trabajando este editor (ver versionPlan).
  const versionBaseRef = useRef(0);
  const descartarBorradorRef = useRef(false);
  // Vacaciones programadas del año que tocan este mes (null = no se sincroniza:
  // mes ya pasado, sin programación o no se pudo leer).
  const vacacionesRef = useRef<VacacionProgramada[] | null>(null);
  const borradorKey = useMemo(() => `plan-trabajo-borrador:${periodo}`, [periodo]);

  useEffect(() => {
    filasRef.current = filas;
  }, [filas]);

  const registrarUndo = useCallback(() => {
    const snapshot = JSON.parse(JSON.stringify(filasRef.current)) as FilaPlanTrabajo[];
    undoRef.current = [...undoRef.current.slice(-29), snapshot];
  }, []);

  const deshacer = useCallback(() => {
    const anterior = undoRef.current.pop();
    if (!anterior) return;
    filasRef.current = anterior;
    setFilas(anterior);
    setGuardado(false);
  }, []);

  useEffect(() => {
    const handleMouseUp = () => {
      if (dragRef.current) {
        dragRef.current.isDragging = false;
        setTimeout(() => { dragRef.current = null; }, 0);
      }
    };
    window.addEventListener("mouseup", handleMouseUp);
    return () => window.removeEventListener("mouseup", handleMouseUp);
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      if (undoRef.current.length === 0) return;
      event.preventDefault();
      deshacer();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deshacer]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!inicializadoRef.current || guardado) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [guardado]);

  const cargarRoster = useCallback(async (): Promise<RosterUser[]> => {
    // Incluimos admin además del personal ESDOMED: un superusuario que también es
    // personal de ESDOMED debe aparecer en el plan. Para no traer admins de TI
    // (sin relación con el plan), el admin solo cuenta si tiene código de marcación.
    // agenda_ce (digitadoras de citas de Consulta Externa) es personal ESDOMED de
    // la nómina MINSAL destacado en Consulta Externa: va en el plan aunque aún no
    // tenga código de marcación (se empareja por uid).
    const snap = await getDocs(
      query(collection(db, "usuarios"), where("role", "in", ["esdomed", "asistente_esdomed", "admin", "agenda_ce"])),
    );
    // Lo mismo con asistente_esdomed: la cuenta genérica del asistente (nombre
    // "admin", sin código) no es una persona del plan.
    const personal = snap.docs.filter((d) => {
      const data = d.data();
      const requiereCodigo = data.role === "admin" || data.role === "asistente_esdomed";
      return !requiereCodigo || Boolean(String(data.codigoMarcacion ?? "").trim());
    });
    // Los dados de baja (activo === false) no forman parte del roster: no se
    // agregan a ningún mes ni se heredan a meses nuevos. Sus filas ya
    // guardadas se conservan (ver sincronizarFilas → conservarFilasSinUsuario).
    const dadosDeBaja: BajaRoster[] = personal
      .filter((d) => d.data().activo === false)
      .map((d) => ({
        uid: d.id,
        codigoMarcacion: String(d.data().codigoMarcacion ?? ""),
        fecha: String(d.data().baja?.fecha ?? ""),
      }));
    const lista = personal
      .filter((d) => d.data().activo !== false)
      .map((d) => {
        const data = d.data();
        return {
          uid: d.id,
          nombre: data.nombre ?? "",
          codigoMarcacion: data.codigoMarcacion ?? "",
          puesto: data.puesto ?? "",
          role: data.role,
        } as RosterUser;
      })
      .sort((a, b) => a.nombre.localeCompare(b.nombre));
    setRosterVigente(lista);
    setBajas(dadosDeBaja);
    return lista;
  }, []);

  const vigentesPorUid = useMemo(() => new Set(rosterVigente.map((u) => u.uid)), [rosterVigente]);
  const vigentesPorCodigo = useMemo(
    () => new Set(rosterVigente.map((u) => normalizarCodigoMarcacion(u.codigoMarcacion)).filter(Boolean)),
    [rosterVigente],
  );

  /** Baja registrada de la persona de una fila (por uid o código), si la hay. */
  const bajaDeFila = (fila: FilaPlanTrabajo): BajaRoster | undefined => {
    const codigo = normalizarCodigoMarcacion(fila.codigoMarcacion);
    return bajas.find(
      (b) => (fila.uid && b.uid === fila.uid) || (codigo !== "" && normalizarCodigoMarcacion(b.codigoMarcacion) === codigo),
    );
  };

  /** True si la fila no corresponde a nadie del roster vigente (baja o usuario eliminado). */
  const filaSinUsuarioVigente = (fila: FilaPlanTrabajo): boolean => {
    const codigo = normalizarCodigoMarcacion(fila.codigoMarcacion);
    if (fila.uid && vigentesPorUid.has(fila.uid)) return false;
    if (codigo !== "" && vigentesPorCodigo.has(codigo)) return false;
    return true;
  };

  useEffect(() => {
    (async () => {
      inicializadoRef.current = false;
      undoRef.current = [];
      setLoading(true);
      try {
        const prevPeriodo = formatPeriodo(mes === 1 ? anio - 1 : anio, mes === 1 ? 12 : mes - 1);
        const [snap, lista, prevSnap, programaVacaciones] = await Promise.all([
          getDoc(doc(db, "planes_trabajo", periodo)),
          cargarRoster(),
          getDoc(doc(db, "planes_trabajo", prevPeriodo)),
          mesSincronizable(anio, mes)
            ? cargarProgramacionVacaciones(anio).catch((err) => {
                console.error("No se pudo leer la programación de vacaciones", err);
                return null;
              })
            : Promise.resolve(null),
        ]);
        const vacaciones = programaVacaciones?.asignaciones ?? null;
        vacacionesRef.current = vacaciones;
        
        if (prevSnap.exists()) {
          setPrevPlanData(prevSnap.data() as PlanTrabajo);
        } else {
          setPrevPlanData(null);
        }

        let filasBase: FilaPlanTrabajo[];
        let quitadosBase: QuitadoPlanTrabajo[] = [];
        let numeroHorasBase = "";
        let metaAdminBase: number | "" = "";
        let metaOperativaBase: number | "" = "";
        if (snap.exists()) {
          const plan = snap.data() as PlanTrabajo;
          numeroHorasBase = plan.numeroHoras ?? "";
          // Un plan guardado conserva sus metas; si no tenía, toma las de RRHH.
          metaAdminBase = plan.metaHorasAdmin ?? programadas?.administrativo ?? "";
          metaOperativaBase = plan.metaHorasOperativas ?? programadas?.operativo ?? "";
          setCreadoMeta({
            creadoEn: plan.creadoEn,
            creadoPorId: plan.creadoPorId,
            creadoPorNombre: plan.creadoPorNombre,
          });
          // Mezcla con el roster para incluir personal nuevo, conservando lo guardado
          // — incluidas las filas de quien ya no está vigente (baja): son historial.
          quitadosBase = plan.quitados ?? [];
          filasBase = sincronizarFilas(lista, plan.filas ?? [], dias.length, {
            conservarFilasSinUsuario: true,
            excluirUids: quitadosBase.map((q) => q.uid),
          });
        } else {
          setCreadoMeta(null);
          const planAnterior = prevSnap.exists() ? prevSnap.data() as PlanTrabajo : null;
          numeroHorasBase = planAnterior?.numeroHoras ?? "";
          // Mes nuevo: manda la programación de RRHH; sin ella, las metas del mes anterior.
          metaAdminBase = programadas?.administrativo ?? planAnterior?.metaHorasAdmin ?? "";
          metaOperativaBase = programadas?.operativo ?? planAnterior?.metaHorasOperativas ?? "";
          filasBase = prepararFilasNuevoPeriodo(lista, planAnterior, anio, mes);
        }

        const planGuardado = snap.exists() ? snap.data() as PlanTrabajo : null;
        const versionGuardada = versionPlan(planGuardado);
        versionBaseRef.current = versionGuardada;

        // El borrador local solo se aplica si se hizo sobre la versión que
        // sigue guardada. Si otro usuario guardó después, se muestra lo guardado
        // y se ofrece recuperar el borrador (avisando que lo reemplazaría).
        let borradorRecuperado = false;
        let borradorObsoleto: BorradorPlanLocal | null = null;
        if (descartarBorradorRef.current) {
          descartarBorradorRef.current = false;
          window.localStorage.removeItem(borradorKey);
        }
        try {
          const raw = window.localStorage.getItem(borradorKey);
          const borrador = raw ? JSON.parse(raw) as BorradorPlanLocal : null;
          if (borrador?.periodo === periodo && Array.isArray(borrador.filas)) {
            const obsoleto = typeof borrador.versionBase === "number"
              ? borrador.versionBase !== versionGuardada
              : versionGuardada > borrador.actualizadoEn;
            if (obsoleto) {
              borradorObsoleto = borrador;
            } else {
              quitadosBase = borrador.quitados ?? quitadosBase;
              filasBase = sincronizarFilas(lista, borrador.filas, dias.length, {
                conservarFilasSinUsuario: true,
                excluirUids: quitadosBase.map((q) => q.uid),
              });
              numeroHorasBase = borrador.numeroHoras ?? numeroHorasBase;
              metaAdminBase = metaDelBorrador(borrador.metaHorasAdmin, metaAdminBase);
              metaOperativaBase = metaDelBorrador(borrador.metaHorasOperativas, metaOperativaBase);
              borradorRecuperado = true;
            }
          }
        } catch {
          window.localStorage.removeItem(borradorKey);
        }

        // Vacaciones programadas del año: se pintan antes que los permisos, así
        // un permiso no cae en un día que ya es VAC. Idempotente vía fila.vacaciones.
        let mensajeVacaciones: string | null = null;
        if (vacaciones) {
          const r = sincronizarVacacionesEnFilas(filasBase, vacaciones, mes);
          mensajeVacaciones = describirCambiosVacaciones(r);
          if (mensajeVacaciones) filasBase = r.filas;
        }

        // Respaldo del puente trámites → plan: aplica permisos personales
        // aprobados que aún no estén reflejados (p. ej. aprobados antes de que
        // existiera el plan de este mes). Idempotente vía fila.permisos.
        let mensajePermisos: string | null = null;
        let aprobados: Awaited<ReturnType<typeof cargarPermisosAprobadosDelPeriodo>> = [];
        try {
          aprobados = await cargarPermisosAprobadosDelPeriodo(anio, mes);
          const r = aplicarPermisosAprobados(filasBase, aprobados, anio, mes);
          if (r.completos + r.parciales > 0) {
            filasBase = r.filas;
            const partes: string[] = [];
            if (r.completos > 0) partes.push(`${r.completos} día(s) marcados PER`);
            if (r.parciales > 0) partes.push(`${r.parciales} fracción(es) de turno anotadas`);
            mensajePermisos = `Se aplicaron permisos personales aprobados de: ${r.empleados.join(", ")} — ${partes.join(" y ")}.`;
          }
        } catch (err) {
          console.error("No se pudieron revisar los permisos aprobados del periodo", err);
        }

        filasRef.current = filasBase;
        setFilas(filasBase);
        setQuitados(quitadosBase);
        setNumeroHoras(numeroHorasBase);
        setMetaHorasAdmin(metaAdminBase);
        setMetaHorasOperativas(metaOperativaBase);
        setGuardado(snap.exists() && !borradorRecuperado && !mensajePermisos && !mensajeVacaciones);
        if (mensajePermisos || mensajeVacaciones) {
          setModalState({
            tipo: "alerta",
            titulo: mensajePermisos && mensajeVacaciones
              ? "Vacaciones y permisos aplicados"
              : mensajeVacaciones ? "Vacaciones programadas aplicadas" : "Permisos aprobados aplicados",
            mensaje: `${[mensajeVacaciones, mensajePermisos].filter(Boolean).join("\n\n")}${borradorRecuperado ? "\n\nAdemás se recuperaron cambios locales pendientes de guardar." : ""}\n\nGuarda el plan para que quede permanente.`,
          });
        } else if (borradorRecuperado) {
          setModalState({
            tipo: "alerta",
            titulo: "Borrador recuperado",
            mensaje: "Se recuperaron los cambios locales que estaban pendientes de guardar en este mes.",
          });
        }
        if (borradorObsoleto) {
          const borrador = borradorObsoleto;
          const quien = planGuardado?.actualizadoPorNombre || planGuardado?.creadoPorNombre || "Otro usuario";
          setConfirmState({
            tipo: "alerta",
            titulo: "Hay una versión guardada más reciente",
            mensaje:
              `${quien} guardó este plan el ${fechaHoraCorta(versionGuardada)}, después de tus cambios locales sin guardar ` +
              `(${fechaHoraCorta(borrador.actualizadoEn)}).\n\nSe muestra la versión guardada. ` +
              `Si recuperas tus cambios y luego guardas, reemplazarás la versión de ${quien}.`,
            textoCancelar: "Quedarme con lo guardado",
            onCancel: () => window.localStorage.removeItem(borradorKey),
            textoConfirmar: "Recuperar mis cambios",
            onConfirm: () => {
              registrarUndo();
              const quitadosBorrador = borrador.quitados ?? [];
              let filasBorrador = sincronizarFilas(lista, borrador.filas, dias.length, {
                conservarFilasSinUsuario: true,
                excluirUids: quitadosBorrador.map((q) => q.uid),
              });
              setQuitados(quitadosBorrador);
              if (vacaciones) filasBorrador = sincronizarVacacionesEnFilas(filasBorrador, vacaciones, mes).filas;
              filasBorrador = aplicarPermisosAprobados(filasBorrador, aprobados, anio, mes).filas;
              filasRef.current = filasBorrador;
              setFilas(filasBorrador);
              setNumeroHoras(borrador.numeroHoras ?? numeroHorasBase);
              setMetaHorasAdmin(metaDelBorrador(borrador.metaHorasAdmin, metaAdminBase));
              setMetaHorasOperativas(metaDelBorrador(borrador.metaHorasOperativas, metaOperativaBase));
              setGuardado(false);
            },
          });
        }
        inicializadoRef.current = true;
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodo, recarga]);

  useEffect(() => {
    if (loading || !inicializadoRef.current || guardado) return;
    const timer = window.setTimeout(() => {
      if (!inicializadoRef.current) return;
      const borrador: BorradorPlanLocal = {
        periodo,
        actualizadoEn: Date.now(),
        versionBase: versionBaseRef.current,
        filas,
        numeroHoras,
        metaHorasAdmin,
        metaHorasOperativas,
        quitados: quitadosVigentes(quitados, filas),
      };
      window.localStorage.setItem(borradorKey, JSON.stringify(borrador));
    }, 700);
    return () => window.clearTimeout(timer);
  }, [borradorKey, filas, guardado, loading, metaHorasAdmin, metaHorasOperativas, numeroHoras, periodo, quitados]);

  const setCelda = (filaIdx: number, diaIdx: number, valor: string, guardarUndo = true): boolean => {
    const filaActual = filasRef.current[filaIdx];
    if (!filaActual) return false;
    const restriccion = validarAsignacionPlan(filaActual, diaIdx + 1, valor, anio, mes, prevPlanData);
    if (restriccion) return false;
    if (guardarUndo) registrarUndo();
    setFilas((prev) =>
      prev.map((f, i) =>
        i === filaIdx ? (
          autocompletarAdministrativoSiCorresponde(f, diaIdx + 1, valor, anio, mes) ?? {
            ...f,
            asignaciones: f.asignaciones.map((c, j) => (j === diaIdx ? valor : c)),
          }
        ) : f,
      ),
    );
    setGuardado(false);
    return true;
  };

  const aplicarArrastreCicloOperativo = (filaIdx: number, diaIdxFinal: number) => {
    const drag = dragRef.current;
    if (!drag?.isDragging || !drag.soloCasillasSugeridas || drag.filaIdx !== filaIdx) return;
    const filaActual = filasRef.current[filaIdx];
    if (!filaActual) return;

    const direccion = diaIdxFinal > drag.diaIdxOrigen ? 1 : -1;
    const destinos: number[] = [];
    for (
      let indice = drag.diaIdxOrigen + (4 * direccion);
      direccion > 0 ? indice <= diaIdxFinal : indice >= diaIdxFinal;
      indice += 4 * direccion
    ) {
      // El arrastre completa el ciclo sin reemplazar códigos colocados manualmente.
      if ((filaActual.asignaciones[indice] ?? "").trim()) continue;
      if (!validarAsignacionPlan(filaActual, indice + 1, drag.valor, anio, mes, prevPlanData)) {
        destinos.push(indice);
      }
    }
    if (destinos.length === 0) return;

    if (!drag.undoGuardado) {
      registrarUndo();
      drag.undoGuardado = true;
    }
    const destinosSet = new Set(destinos);
    setFilas((prev) => prev.map((fila, indiceFila) => (
      indiceFila === filaIdx
        ? {
            ...fila,
            asignaciones: fila.asignaciones.map((codigo, indiceDia) => (
              destinosSet.has(indiceDia) ? drag.valor : codigo
            )),
          }
        : fila
    )));
    setGuardado(false);
  };

  const setGrupo = (filaIdx: number, grupo: string) => {
    registrarUndo();
    setFilas((prev) => prev.map((f, i) => (
      i === filaIdx ? normalizarMetadatosFilaPlan({
        ...f,
        grupo,
        // La jornada es de la persona, no del grupo: un administrativo destacado
        // en Emergencia o Consulta Externa sigue con la meta administrativa. Solo
        // el grupo "Administrativo" la fija; para cambiarla está "Jornada".
        tipoJornada:
          grupo === "Administrativo"
            ? "Administrativo"
            : (f.tipoJornada
              ?? (configPersonalPlan(f.codigoMarcacion)?.tipoJornada === "Administrativo" ? "Administrativo" : "Operativo")),
      }) : f
    )));
    setGuardado(false);
  };

  const setJornada = (filaIdx: number, tipoJornada: "Administrativo" | "Operativo") => {
    registrarUndo();
    setFilas((prev) => prev.map((f, i) => {
      if (i !== filaIdx) return f;
      // Un operativo no va en el grupo "Administrativo": queda sin grupo para elegirle uno.
      const grupo = tipoJornada === "Operativo" && f.grupo?.trim() === "Administrativo" ? "" : f.grupo;
      return normalizarMetadatosFilaPlan({ ...f, grupo, tipoJornada });
    }));
    setGuardado(false);
  };

  const limpiarFila = (filaIdx: number) => {
    registrarUndo();
    setFilas((prev) =>
      prev.map((f, i) =>
        i === filaIdx ? { ...f, asignaciones: f.asignaciones.map(() => "") } : f,
      ),
    );
    setGuardado(false);
  };

  // Quita la fila de ESTE mes. Sirve para cualquier fila: dados de baja,
  // cuentas que no son personas o quien no trabaja ese mes. Si la persona sigue
  // en el roster, se anota en `quitados` para que la sincronización no la
  // vuelva a agregar. Los demás meses no se tocan; hay que guardar.
  const quitarFila = (filaIdx: number) => {
    const fila = filas[filaIdx];
    registrarUndo();
    if (fila?.uid && !filaSinUsuarioVigente(fila)) {
      const uid = fila.uid;
      setQuitados((prev) => (prev.some((q) => q.uid === uid) ? prev : [...prev, { uid, nombre: fila.nombre }]));
    }
    setFilas((prev) => prev.filter((_, i) => i !== filaIdx));
    setPicker(null);
    setGuardado(false);
  };

  // Mueve una fila arriba/abajo dentro de su mismo grupo. Renumera `orden`
  // según el orden visible actual y luego intercambia con el vecino.
  const moverFila = (filaIdx: number, dir: -1 | 1) => {
    registrarUndo();
    setFilas((prev) => {
      const display = prev.map((f, i) => ({ f, i })).sort((a, b) => compararFilasPlan(a.f, b.f));
      const pos = display.findIndex((d) => d.i === filaIdx);
      if (pos === -1) return prev;
      const destino = pos + dir;
      if (destino < 0 || destino >= display.length) return prev;
      // Solo se reordena dentro del mismo grupo.
      const grupoActual = (display[pos].f.grupo ?? "").trim();
      const grupoVecino = (display[destino].f.grupo ?? "").trim();
      if (grupoActual !== grupoVecino) return prev;
      // Posición de cada fila en el orden visible (orden manual explícito).
      const ordenPorIdx = new Map(display.map((d, idx) => [d.i, idx]));
      ordenPorIdx.set(display[pos].i, destino);
      ordenPorIdx.set(display[destino].i, pos);
      return prev.map((f, i) => ({ ...f, orden: ordenPorIdx.get(i) }));
    });
    setGuardado(false);
  };

  const descargarExcel = (tipo: TipoPlan) => {
    void exportarPlanExcel(
      {
        anio,
        mes,
        numeroHoras: textoNumeroHoras({ numeroHoras, metaHorasAdmin, metaHorasOperativas }),
        filas: filas.map((f) => ({
          uid: f.uid,
          codigoMarcacion: f.codigoMarcacion ?? "",
          nombre: f.nombre,
          puesto: f.puesto ?? "",
          tipoJornada: f.tipoJornada,
          grupo: f.grupo ?? "",
          asignaciones: f.asignaciones,
          observaciones: f.observaciones ?? "",
          // Firestore no acepta `undefined`; solo guardamos orden si es manual.
          ...(typeof f.orden === "number" ? { orden: f.orden } : {}),
        })),
      },
      tipo,
    );
  };

  // Devuelve al plan del mes a alguien que se había quitado con "Quitar de este mes".
  const volverAAgregar = (uid: string) => {
    registrarUndo();
    const restantes = quitadosVigentes(quitados, filas).filter((q) => q.uid !== uid);
    setQuitados(restantes);
    setFilas((prev) => sincronizarFilas(rosterVigente, prev, dias.length, {
      conservarFilasSinUsuario: true,
      excluirUids: restantes.map((q) => q.uid),
    }));
    setGuardado(false);
  };

  const sincronizar = async () => {
    const lista = await cargarRoster();
    registrarUndo();
    // Agrega personal nuevo y conserva las filas ya existentes; a quien fue
    // dado de baja se le quita con "Quitar de este mes", nunca por sincronizar.
    // Quien se quitó a mano de este mes no se vuelve a agregar.
    setFilas((prev) => sincronizarFilas(lista, prev, dias.length, {
      conservarFilasSinUsuario: true,
      excluirUids: quitadosVigentes(quitados, prev).map((q) => q.uid),
    }));
    setModalState({ tipo: "exito", titulo: "Sincronización Completa", mensaje: "El listado de personal se ha actualizado con los usuarios ESDOMED vigentes. Las filas de personal dado de baja se conservan; puedes quitarlas con el botón de cada fila." });
    setGuardado(false);
  };

  const copiarMesAnterior = async () => {
    const prevPeriodo = formatPeriodo(mes === 1 ? anio - 1 : anio, mes === 1 ? 12 : mes - 1);
    const snap = await getDoc(doc(db, "planes_trabajo", prevPeriodo));
    if (!snap.exists()) {
      setModalState({ tipo: "alerta", titulo: "Sin datos", mensaje: `No hay plan guardado para ${labelPeriodo(prevPeriodo)} del cual copiar el patrón.` });
      return;
    }
    const prevPlan = snap.data() as PlanTrabajo;
    registrarUndo();
    // La copia no trae vacaciones del mes anterior: se pintan las de este mes.
    setFilas((prev) => {
      const copiadas = copiarFilasMesAnterior(prev, prevPlan, anio, mes);
      return vacacionesRef.current ? sincronizarVacacionesEnFilas(copiadas, vacacionesRef.current, mes).filas : copiadas;
    });
    if (!numeroHoras && prevPlan.numeroHoras) setNumeroHoras(prevPlan.numeroHoras);
    // Las metas no se copian si RRHH ya programó este mes.
    const metaAdminCopia = programadas?.administrativo ?? prevPlan.metaHorasAdmin;
    const metaOperativaCopia = programadas?.operativo ?? prevPlan.metaHorasOperativas;
    if (metaHorasAdmin === "" && metaAdminCopia) setMetaHorasAdmin(metaAdminCopia);
    if (metaHorasOperativas === "" && metaOperativaCopia) setMetaHorasOperativas(metaOperativaCopia);
    setModalState({ tipo: "exito", titulo: "Patrón Copiado", mensaje: `Se han copiado los turnos desde ${labelPeriodo(prevPeriodo)}. Las vacaciones de ese mes no se copian; se marcan las programadas para este mes. Por favor, ajusta los detalles antes de guardar.` });
    setGuardado(false);
  };

  const descartarCambios = () => {
    setConfirmState({
      tipo: "peligro",
      titulo: "Descartar cambios sin guardar",
      mensaje: creadoMeta
        ? "Se perderán los cambios que no has guardado y se cargará la última versión guardada del plan."
        : "Se perderán los cambios que no has guardado y el mes se volverá a armar a partir del plan anterior.",
      textoConfirmar: "Descartar cambios",
      onConfirm: () => {
        descartarBorradorRef.current = true;
        window.localStorage.removeItem(borradorKey);
        setRecarga((n) => n + 1);
      },
    });
  };

  const guardar = () => {
    if (!profile) return;

    const advertencias: string[] = [];
    const reglas = validarReglasFilasPlan(filas, anio, mes, prevPlanData);
    if (reglas.errores.length > 0) {
      setModalState({
        tipo: "error",
        titulo: "Plan con asignaciones inválidas",
        mensaje: `${reglas.errores.slice(0, 12).join("\n")}${reglas.errores.length > 12 ? `\n\nY ${reglas.errores.length - 12} error(es) más.` : ""}`,
      });
      return;
    }
    if (reglas.advertencias.length > 0) {
      advertencias.push(reglas.advertencias.join("\n"));
    }

    const diasIncompletos = conteoOperativosPorDia
      .map((count, idx) => count < 2 ? idx + 1 : null)
      .filter((val): val is number => val !== null);
    if (diasIncompletos.length > 0) {
      advertencias.push(`Días con menos de 2 operativos de grupo asignados (sin contar emergencia, apoyo diurno ni consulta externa): ${diasIncompletos.join(", ")}.`);
    }

    // Las vacaciones siempre son un periodo de 15 días: avisar si alguien tiene
    // una cantidad distinta (menos o más).
    const vacIncorrectas = filas
      .map((f) => ({ nombre: f.nombre, vac: contarMarca(f.asignaciones, "VAC") }))
      .filter((x) => x.vac > 0 && x.vac !== 15);
    if (vacIncorrectas.length > 0) {
      advertencias.push(
        "Personal con vacaciones distintas de 15 días (deben ser exactamente 15):\n" +
          vacIncorrectas.map((x) => `  • ${x.nombre}: ${x.vac} día(s) VAC`).join("\n"),
      );
    }

    if (advertencias.length > 0) {
      setConfirmState({
        tipo: "alerta",
        titulo: "Revisa antes de guardar",
        mensaje: advertencias.length === 1
          ? "El plan tiene una advertencia. Puedes corregirla o guardarlo de todas formas."
          : `El plan tiene ${advertencias.length} advertencias. Puedes corregirlas o guardarlo de todas formas.`,
        avisos: advertencias,
        textoConfirmar: "Guardar igual",
        onConfirm: () => { void ejecutarGuardado(); },
      });
      return;
    }

    void ejecutarGuardado();
  };

  const ejecutarGuardado = async (reemplazarVersionAjena = false) => {
    if (!profile) return;

    setSaving(true);
    try {
      // Si alguien guardó este mes mientras se editaba, no pisarlo sin avisar.
      if (!reemplazarVersionAjena) {
        const actual = await getDoc(doc(db, "planes_trabajo", periodo));
        const planActual = actual.exists() ? actual.data() as PlanTrabajo : null;
        const versionActual = versionPlan(planActual);
        if (versionActual !== versionBaseRef.current) {
          const quien = planActual?.actualizadoPorNombre || planActual?.creadoPorNombre || "Otro usuario";
          setSaving(false);
          setConfirmState({
            tipo: "alerta",
            titulo: "Otro usuario guardó este plan",
            mensaje:
              `${quien} guardó este plan el ${fechaHoraCorta(versionActual)}, mientras tú lo editabas.\n\n` +
              `Si guardas, su versión se reemplaza por la tuya. Para ver la de ${quien}, usa "Descartar cambios".`,
            textoConfirmar: "Reemplazar con la mía",
            onConfirm: () => { void ejecutarGuardado(true); },
          });
          return;
        }
      }

      const ahora = new Date();
      const payload: PlanTrabajo = {
        periodo,
        anio,
        mes,
        numeroHoras: numeroHoras.trim(),
        ...(metaHorasAdmin === "" ? {} : { metaHorasAdmin: Number(metaHorasAdmin) }),
        ...(metaHorasOperativas === "" ? {} : { metaHorasOperativas: Number(metaHorasOperativas) }),
        ...(quitadosVigentes(quitados, filas).length ? { quitados: quitadosVigentes(quitados, filas) } : {}),
        filas: filas.map((f) => ({
          uid: f.uid,
          codigoMarcacion: f.codigoMarcacion ?? "",
          nombre: f.nombre,
          puesto: f.puesto ?? "",
          ...(f.tipoJornada ? { tipoJornada: f.tipoJornada } : {}),
          grupo: f.grupo ?? "",
          asignaciones: f.asignaciones,
          observaciones: f.observaciones ?? "",
          // Firestore no acepta `undefined`; solo guardamos orden si es manual.
          ...(typeof f.orden === "number" ? { orden: f.orden } : {}),
          // Procedencia de permisos de trámites aprobados aplicados este mes.
          ...(f.permisos?.length ? { permisos: f.permisos } : {}),
          // Días VAC que pintó la programación anual (para poder moverlos).
          ...(f.vacaciones?.length ? { vacaciones: f.vacaciones } : {}),
        })),
        creadoEn: creadoMeta?.creadoEn ?? ahora,
        creadoPorId: creadoMeta?.creadoPorId ?? profile.uid,
        creadoPorNombre: creadoMeta?.creadoPorNombre ?? profile.nombre,
        actualizadoEn: ahora,
        actualizadoPorId: profile.uid,
        actualizadoPorNombre: profile.nombre,
      };
      // Firestore no acepta `undefined`; uid puede faltar en filas sin usuario.
      payload.filas = payload.filas.map((f) => (f.uid ? f : { ...f, uid: "" }));
      await setDoc(doc(db, "planes_trabajo", periodo), payload);
      versionBaseRef.current = ahora.getTime();
      window.localStorage.removeItem(borradorKey);
      undoRef.current = [];
      if (!creadoMeta) {
        setCreadoMeta({ creadoEn: ahora, creadoPorId: profile.uid, creadoPorNombre: profile.nombre });
      }
      setGuardado(true);
      setModalState({ tipo: "exito", titulo: "Plan Guardado", mensaje: "Los cambios se han guardado exitosamente en la base de datos." });
    } catch (e) {
      setModalState({ tipo: "error", titulo: "Error al Guardar", mensaje: "Hubo un problema guardando el plan: " + (e instanceof Error ? e.message : "desconocido") });
    } finally {
      setSaving(false);
    }
  };

  const filaActiva = picker ? filas[picker.filaIdx] : null;

  // Filas ordenadas por grupo y orden manual (con respaldo alfabético),
  // conservando el índice original (para editar).
  const filasOrdenadas = useMemo(
    () =>
      filas
        .map((f, i) => ({ f, i }))
        .sort((a, b) => compararFilasPlan(a.f, b.f)),
    [filas],
  );

  const moverFocoCuadricula = (
    displayIdx: number,
    diaIdx: number,
    tecla: "ArrowUp" | "ArrowDown" | "ArrowLeft" | "ArrowRight",
  ) => {
    let siguienteFila = displayIdx;
    let siguienteDia = diaIdx;
    if (tecla === "ArrowUp") siguienteFila--;
    if (tecla === "ArrowDown") siguienteFila++;
    if (tecla === "ArrowLeft") siguienteDia--;
    if (tecla === "ArrowRight") siguienteDia++;
    if (
      siguienteFila < 0 ||
      siguienteFila >= filasOrdenadas.length ||
      siguienteDia < 0 ||
      siguienteDia >= dias.length
    ) return;

    document.querySelector<HTMLButtonElement>(
      `button[data-plan-cell="true"][data-display-idx="${siguienteFila}"][data-dia-idx="${siguienteDia}"]`,
    )?.focus();
  };

  const pegarBloqueCodigos = (
    texto: string,
    inicio: { filaIdx: number; diaIdx: number } | null = picker,
  ) => {
    if (!inicio) return;
    const bloque = parsearBloqueCodigos(texto);
    const display = filasRef.current
      .map((f, i) => ({ f, i }))
      .sort((a, b) => compararFilasPlan(a.f, b.f));
    const inicioFilaVisual = display.findIndex(({ i }) => i === inicio.filaIdx);
    if (inicioFilaVisual < 0) return;

    const siguientes = filasRef.current.map((fila) => ({
      ...fila,
      asignaciones: [...fila.asignaciones],
    }));
    const incidencias: string[] = [];
    let aplicados = 0;
    let fueraDeRango = 0;

    bloque.forEach((filaPegada, desplazamientoFila) => {
      const destinoVisual = display[inicioFilaVisual + desplazamientoFila];
      if (!destinoVisual) {
        fueraDeRango += filaPegada.filter((valor) => valor.trim()).length;
        return;
      }
      const filaDestino = siguientes[destinoVisual.i];
      filaPegada.forEach((valorPegado, desplazamientoDia) => {
        const codigo = valorPegado.trim().toUpperCase();
        if (!codigo) return;
        const diaIdx = inicio.diaIdx + desplazamientoDia;
        if (diaIdx >= filaDestino.asignaciones.length) {
          fueraDeRango++;
          return;
        }
        if (!getHorario(codigo) && !esMarcaEspecial(codigo)) {
          incidencias.push(`${codigo}: código no reconocido`);
          return;
        }
        const restriccion = validarAsignacionPlan(
          filaDestino,
          diaIdx + 1,
          codigo,
          anio,
          mes,
          prevPlanData,
        );
        if (restriccion) {
          incidencias.push(restriccion);
          return;
        }
        filaDestino.asignaciones[diaIdx] = codigo;
        aplicados++;
      });
    });

    if (fueraDeRango > 0) incidencias.push(`${fueraDeRango} código(s) quedaron fuera del mes o de la lista.`);
    if (aplicados > 0) {
      registrarUndo();
      filasRef.current = siguientes;
      setFilas(siguientes);
      setGuardado(false);
    }
    setPicker(null);

    if (incidencias.length > 0 || aplicados === 0) {
      const unicas = [...new Set(incidencias)];
      setModalState({
        tipo: aplicados > 0 ? "alerta" : "error",
        titulo: aplicados > 0 ? "Pegado parcial" : "No se pegaron códigos",
        mensaje: [
          aplicados > 0 ? `Se pegaron ${aplicados} código(s).` : "No se encontró ningún código válido para pegar.",
          ...unicas.slice(0, 5),
          ...(unicas.length > 5 ? [`Y ${unicas.length - 5} incidencia(s) más.`] : []),
        ].join("\n"),
      });
    }
  };

  // Cuatro contadores EXCLUYENTES: cada turno suma solo a uno según el grupo
  // de la fila. El de operativos cubre a los grupos regulares (y filas sin
  // grupo); emergencia, apoyo diurno y consulta externa llevan cada uno su
  // propia fila de totales y no cuentan para el mínimo de 2 operativos.
  // Consulta externa, apoyo diurno y emergencia cuentan cualquier jornada
  // (pueden llevar un administrativo destacado con su código MA/TO); los
  // demás, solo turnos operativos/hospitalarios.
  const conteoOperativosPorDia = new Array(dias.length).fill(0);
  const conteoEmergenciaPorDia = new Array(dias.length).fill(0);
  const conteoApoyoDiurnoPorDia = new Array(dias.length).fill(0);
  const conteoConsultaExternaPorDia = new Array(dias.length).fill(0);
  filas.forEach((fila) => {
    const grupo = fila.grupo?.trim();
    fila.asignaciones.forEach((celda, diaIdx) => {
      const horario = getHorario(celda);
      if (horario && grupo === "Consulta Externa") {
        conteoConsultaExternaPorDia[diaIdx]++;
      } else if (horario && grupo === "Equipo de apoyo diurno / emergencia") {
        conteoApoyoDiurnoPorDia[diaIdx]++;
      } else if (horario && grupo === "Equipo de emergencia") {
        // También cuenta al administrativo destacado en emergencia (código MA…).
        conteoEmergenciaPorDia[diaIdx]++;
      } else if (horario && (horario.tipo === "Turno Operativo" || horario.tipo === "Turno Hospitalario")) {
        conteoOperativosPorDia[diaIdx]++;
      }
    });
  });

  const colSpanTotal = dias.length + 2; // Personal + días + Hrs

  const renderFilaTotal = (tipo: "emergencia" | "apoyo" | "consulta" | "operativos") => {
    const configuracion = {
      emergencia: {
        etiqueta: "Total Emergencia / Día:",
        conteos: conteoEmergenciaPorDia,
        fila: "bg-rose-50 dark:bg-rose-950/20 border-t-2 border-rose-200 dark:border-rose-900/60",
        fija: "bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border-r border-rose-200 dark:border-rose-900/60",
        celda: "border-r border-rose-100 dark:border-rose-900/40",
        caja: "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300",
        final: "border-l border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950",
      },
      apoyo: {
        etiqueta: "Total Apoyo diurno / Día:",
        conteos: conteoApoyoDiurnoPorDia,
        fila: "bg-orange-50 dark:bg-orange-950/20 border-t-2 border-orange-200 dark:border-orange-900/60",
        fija: "bg-orange-50 dark:bg-orange-950 text-orange-700 dark:text-orange-300 border-r border-orange-200 dark:border-orange-900/60",
        celda: "border-r border-orange-100 dark:border-orange-900/40",
        caja: "bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300",
        final: "border-l border-orange-200 dark:border-orange-900/60 bg-orange-50 dark:bg-orange-950",
      },
      consulta: {
        etiqueta: "Total Consulta Externa / Día:",
        conteos: conteoConsultaExternaPorDia,
        fila: "bg-slate-100 dark:bg-slate-800/60 border-t-2 border-slate-300 dark:border-slate-600",
        fija: "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-r border-slate-300 dark:border-slate-600",
        celda: "border-r border-slate-200 dark:border-slate-700/60",
        caja: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
        final: "border-l border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-slate-800",
      },
      operativos: {
        etiqueta: "Total Operativos de Grupo / Día:",
        conteos: conteoOperativosPorDia,
        fila: "bg-slate-50 dark:bg-slate-800/80 border-t-2 border-slate-200 dark:border-slate-700",
        fija: "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border-r border-slate-200 dark:border-slate-700",
        celda: "border-r border-slate-100 dark:border-slate-700/50",
        caja: "",
        final: "border-l border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800",
      },
    }[tipo];

    return (
      <tr className={configuracion.fila}>
        <td className={`sticky left-0 z-10 px-2 py-2 font-bold text-[10px] text-right uppercase tracking-wider ${configuracion.fija}`}>
          {configuracion.etiqueta}
        </td>
        {dias.map((d, diaIdx) => {
          const count = configuracion.conteos[diaIdx];
          const faltan = tipo === "operativos" && count < 2;
          const cajaOperativos = faltan
            ? "bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-400 border border-rose-300 dark:border-rose-700/80 shadow-sm"
            : "text-emerald-700 bg-emerald-50 dark:bg-emerald-900/30 dark:text-emerald-400";
          return (
            <td key={`tot-${tipo}-${d}`} className={`text-center font-bold text-[10px] py-1 last:border-r-0 ${configuracion.celda}`}>
              <div
                className={`mx-auto w-7 h-6 flex items-center justify-center rounded transition-colors ${
                  tipo === "operativos" ? cajaOperativos : configuracion.caja
                }`}
                title={tipo === "operativos" ? (faltan ? "Se requieren al menos 2 operativos de grupo" : "Cobertura operativa OK") : undefined}
              >
                {count}
              </div>
            </td>
          );
        })}
        <td className={configuracion.final}></td>
      </tr>
    );
  };

  return (
    <div className="px-3 sm:px-5 py-5">
      {/* Encabezado + acciones */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="min-w-0">
          <Link prefetch={false} href="/esdomed-horarios/planes" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">
            <ArrowLeft size={13} /> Planes
          </Link>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-heading">
            {labelPeriodo(periodo)}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={sincronizar} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
            <RefreshCw size={14} /> Sincronizar
          </button>
          <button onClick={copiarMesAnterior} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
            <Copy size={14} /> Copiar mes anterior
          </button>
          <div className="flex gap-2">
            <Link prefetch={false} href={`/esdomed-horarios/planes/${periodo}/imprimir?tipo=institucional`} target="_blank" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
              <Printer size={14} /> Imprimir Inst.
            </Link>
            <Link prefetch={false} href={`/esdomed-horarios/planes/${periodo}/imprimir?tipo=manpower`} target="_blank" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors">
              <Printer size={14} /> Imprimir MPW
            </Link>
          </div>
          <div className="flex gap-2">
            <button onClick={() => descargarExcel("institucional")} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors">
              <FileSpreadsheet size={14} /> Excel Inst.
            </button>
            <button onClick={() => descargarExcel("manpower")} className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 px-3 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors">
              <FileSpreadsheet size={14} /> Excel MPW
            </button>
          </div>
          {!guardado && !loading && (
            <button
              onClick={descartarCambios}
              disabled={saving}
              title="Descarta los cambios sin guardar y carga la última versión guardada"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              <RotateCcw size={14} /> Descartar cambios
            </button>
          )}
          <button
            onClick={guardar}
            disabled={saving}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white transition-colors active:scale-[0.98] disabled:opacity-50 ${
              guardado
                ? "bg-emerald-600"
                : "bg-blue-600 hover:bg-blue-500 dark:bg-[var(--color-institutional-navy)] dark:hover:bg-blue-800 dark:ring-1 dark:ring-[#c9a892]/35"
            }`}
          >
            {guardado ? <Check size={15} /> : <Save size={15} />}
            {saving ? "Guardando..." : guardado ? "Guardado" : "Guardar"}
          </button>
        </div>
      </div>

      {quitadosVigentes(quitados, filas).length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 text-xs shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <span className="font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Quitados de este mes:</span>
          {quitadosVigentes(quitados, filas).map((q) => (
            <span key={q.uid} className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:text-slate-200">
              {q.nombre}
              <button
                type="button"
                onClick={() => volverAAgregar(q.uid)}
                className="font-semibold text-blue-600 hover:underline dark:text-blue-400"
                title={`Volver a agregar a ${q.nombre} a ${labelPeriodo(periodo)}`}
              >
                Volver a agregar
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Metas de horas */}
      <div className="mb-4 flex flex-wrap items-center gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-3 shadow-sm">
        <div className="flex items-center gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Meta Hrs Admin:</label>
          <input
            type="number"
            value={metaHorasAdmin}
            onChange={(e) => { setMetaHorasAdmin(e.target.value ? Number(e.target.value) : ""); setGuardado(false); }}
            placeholder="Ej: 168"
            className="w-24 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-center"
          />
          {programadas && (
            <MetaProgramada
              actual={metaHorasAdmin}
              oficial={programadas.administrativo}
              anio={anio}
              onUsar={() => { setMetaHorasAdmin(programadas.administrativo); setGuardado(false); }}
            />
          )}
        </div>
        <div className="flex items-center gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Meta Hrs Operativas:</label>
          <input
            type="number"
            value={metaHorasOperativas}
            onChange={(e) => { setMetaHorasOperativas(e.target.value ? Number(e.target.value) : ""); setGuardado(false); }}
            placeholder="Ej: 160"
            className="w-24 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-blue-500 text-center"
          />
          {programadas && (
            <MetaProgramada
              actual={metaHorasOperativas}
              oficial={programadas.operativo}
              anio={anio}
              onUsar={() => { setMetaHorasOperativas(programadas.operativo); setGuardado(false); }}
            />
          )}
        </div>
        <div className="flex items-center gap-2 ml-auto">
          <label className="text-xs font-semibold text-slate-500 dark:text-slate-400" title="Se imprime en «Número de horas». Si queda vacía, se imprimen las metas.">
            Número de horas impreso (opcional):
          </label>
          <input
            value={numeroHoras}
            onChange={(e) => { setNumeroHoras(e.target.value); setGuardado(false); }}
            placeholder={textoNumeroHoras({ metaHorasAdmin, metaHorasOperativas }) === "—" ? "Ej: 168 Adm / 168 Ope" : textoNumeroHoras({ metaHorasAdmin, metaHorasOperativas })}
            className="w-64 bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-lg px-2 py-1.5 text-sm text-slate-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-[#c9a892]"
          />
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <div className="w-6 h-6 border-2 border-[#c9a892] border-t-transparent rounded-full animate-spin" />
        </div>
      ) : filas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 px-6 py-12 text-center">
          <Users size={28} className="mx-auto text-slate-400" />
          <p className="mt-3 text-sm font-semibold text-slate-700 dark:text-slate-200">No hay personal ESDOMED registrado</p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            Crea usuarios con rol ESDOMED o Asistente Administrativo ESDOMED (con su código de marcación) y luego pulsa “Sincronizar”.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-2 text-[11px] text-slate-400">
            Un clic selecciona una casilla; usa las flechas para moverte y Ctrl+C, Ctrl+V o Backspace/Supr para editar. En operativos, arrastra un turno a izquierda o derecha para repetirlo cada cuatro días.
          </p>
          <div className="overflow-auto max-h-[calc(100vh-14rem)] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="border-collapse text-xs">
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-30 bg-slate-50 dark:bg-slate-800 px-2 py-2 text-left font-semibold text-slate-600 dark:text-slate-300 min-w-[170px] border-r border-b border-slate-200 dark:border-slate-700">
                    Personal
                  </th>
                  {dias.map((d, i) => {
                    const finde = iniciales[i] === "S" || iniciales[i] === "D";
                    return (
                      <th key={d} className={`sticky top-0 z-20 px-0 py-1 text-center font-semibold w-9 border-b border-slate-200 dark:border-slate-700 ${finde ? "bg-rose-50 dark:bg-rose-950 text-rose-500" : "bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400"}`}>
                        <div className="text-[9px] leading-none">{iniciales[i]}</div>
                        <div className="text-[11px] tabular-nums">{d}</div>
                      </th>
                    );
                  })}
                  <th className="sticky top-0 z-20 bg-slate-50 dark:bg-slate-800 px-2 py-2 text-center font-semibold text-slate-600 dark:text-slate-300 border-l border-b border-slate-200 dark:border-slate-700">Hrs</th>
                </tr>
              </thead>
              <tbody>
                {(() => {
                  let grupoPrev: string | null = "__init__";
                  return filasOrdenadas.map(({ f: fila, i: filaIdx }, displayIdx) => {
                    // Persona sin usuario vigente: etiqueta + opción de quitar la fila del mes.
                    const sinUsuarioVigente = filaSinUsuarioVigente(fila);
                    const baja = sinUsuarioVigente ? bajaDeFila(fila) : undefined;
                    const fechaBaja = baja?.fecha ? baja.fecha.split("-").reverse().join("/") : "";
                    const total = totalHorasFila(fila.asignaciones);
                    const vac = contarMarca(fila.asignaciones, "VAC");
                    const grupoActual = fila.grupo?.trim() || "";
                    const isAdministrativo = esAdministrativoPlan(fila);
                    const metaBase = isAdministrativo ? metaHorasAdmin : metaHorasOperativas;
                    // Regla: un operativo con periodo de vacaciones (15 días VAC)
                    // trabaja medio mes, así que su meta de horas baja a la mitad.
                    const metaReducida = !isAdministrativo && vac >= 15;
                    const targetHoras = typeof metaBase === "number" && metaReducida ? metaBase / 2 : metaBase;
                    const metaValida = typeof targetHoras === "number" && targetHoras > 0;
                    const dif = metaValida ? total - targetHoras : 0;

                    // Guía de turnos cada 4 días (solo operativos).
                    const sugerencias = isAdministrativo ? [] : casillasSugeridasPlan(fila, prevPlanData);

                    // ¿Hay vecino del mismo grupo arriba/abajo? (para habilitar mover)
                    const grupoVecino = (di: number) => (filasOrdenadas[di]?.f.grupo?.trim() || "") === grupoActual;
                    const puedeSubir = displayIdx > 0 && grupoVecino(displayIdx - 1);
                    const puedeBajar = displayIdx < filasOrdenadas.length - 1 && grupoVecino(displayIdx + 1);

                    const mostrarHeader = grupoActual !== grupoPrev;
                    grupoPrev = grupoActual;
                    const estiloGrupo = grupoActual ? COLOR_GRUPO[grupoActual] : null;
                    const grupoSiguiente = filasOrdenadas[displayIdx + 1]?.f.grupo?.trim() || "";
                    const esFinDeGrupo = grupoActual !== grupoSiguiente;
                    const totalDelGrupo = {
                      "Grupo 4": "operativos",
                      "Equipo de emergencia": "emergencia",
                      "Equipo de apoyo diurno / emergencia": "apoyo",
                      "Consulta Externa": "consulta",
                    }[grupoActual] as "emergencia" | "apoyo" | "consulta" | "operativos" | undefined;

                    return (
                      <Fragment key={fila.uid || fila.codigoMarcacion || filaIdx}>
                        {mostrarHeader && (
                          <tr>
                            <td colSpan={colSpanTotal} className={`px-0 py-0 border-t border-slate-200 dark:border-slate-700 ${estiloGrupo ? estiloGrupo.barra : "bg-slate-100 dark:bg-slate-800/80"}`}>
                              <span className="sticky left-0 inline-flex items-center gap-1.5 px-2 py-1 text-[11px] font-bold uppercase tracking-wide">
                                {estiloGrupo && <span className={`h-2 w-2 rounded-full ${estiloGrupo.dot}`} />}
                                {grupoActual || "Sin grupo asignado"}
                              </span>
                            </td>
                          </tr>
                        )}
                        <tr className="border-t border-slate-100 dark:border-slate-800">
                          <td className="sticky left-0 z-10 bg-white dark:bg-slate-900 px-2 py-1.5 border-r border-slate-200 dark:border-slate-700 min-w-[190px] max-w-[190px]">
                            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-slate-800 dark:text-slate-100 leading-tight">
                              {estiloGrupo && <span className={`h-2 w-2 shrink-0 rounded-full ${estiloGrupo.dot}`} />}
                              <span className="truncate" title={fila.nombre}>{fila.nombre}</span>
                              {sinUsuarioVigente && (
                                <span
                                  title={baja
                                    ? `Dado de baja${fechaBaja ? ` el ${fechaBaja}` : ""}. La fila se conserva como historial de este mes; no pasará a meses nuevos.`
                                    : "Sin usuario vigente en el sistema. La fila se conserva como historial de este mes; no pasará a meses nuevos."}
                                  className={`shrink-0 rounded-full border px-1.5 py-px text-[9px] font-bold uppercase tracking-wide ${
                                    baja
                                      ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/60 dark:text-rose-300"
                                      : "border-slate-300 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                                  }`}
                                >
                                  {baja ? "Baja" : "Sin usuario"}
                                </span>
                              )}
                              <span className="ml-auto shrink-0 flex items-center">
                                <button
                                  onClick={() => moverFila(filaIdx, -1)}
                                  disabled={!puedeSubir}
                                  title="Subir dentro del grupo"
                                  className="p-1 rounded-md text-slate-300 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-600 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                >
                                  <ChevronUp size={13} />
                                </button>
                                <button
                                  onClick={() => moverFila(filaIdx, 1)}
                                  disabled={!puedeBajar}
                                  title="Bajar dentro del grupo"
                                  className="p-1 rounded-md text-slate-300 hover:text-slate-700 hover:bg-slate-100 dark:text-slate-600 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                                >
                                  <ChevronDown size={13} />
                                </button>
                                <button
                                  onClick={() => setConfirmState({
                                    tipo: "peligro",
                                    titulo: "Limpiar horarios",
                                    mensaje: `Se borrarán todas las asignaciones de ${fila.nombre} en ${labelPeriodo(periodo)}.\n\nDeberás guardar el plan para que el cambio sea permanente. ¿Continuar?`,
                                    textoConfirmar: "Sí, limpiar",
                                    onConfirm: () => limpiarFila(filaIdx),
                                  })}
                                  title={`Limpiar todos los horarios de ${fila.nombre}`}
                                  className="p-1 rounded-md text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-600 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 transition-colors"
                                >
                                  <Trash2 size={13} />
                                </button>
                                <button
                                  onClick={() => setConfirmState({
                                    tipo: "peligro",
                                    titulo: "Quitar de este mes",
                                    mensaje: `${sinUsuarioVigente ? `${fila.nombre} ${baja ? `fue dado de baja${fechaBaja ? ` el ${fechaBaja}` : ""}` : "ya no tiene usuario vigente"}.\n\n` : ""}Se quitará la fila de ${fila.nombre} de ${labelPeriodo(periodo)} únicamente; los demás meses no cambian${sinUsuarioVigente ? "" : " y al sincronizar no se volverá a agregar (se puede devolver con \"Volver a agregar\")"}. Deberás guardar el plan para que el cambio sea permanente. ¿Continuar?`,
                                    textoConfirmar: "Sí, quitar",
                                    onConfirm: () => quitarFila(filaIdx),
                                  })}
                                  title={`Quitar a ${fila.nombre} del plan de ${labelPeriodo(periodo)}`}
                                  className={`p-1 rounded-md transition-colors ${
                                    sinUsuarioVigente
                                      ? "text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:text-rose-300 dark:hover:bg-rose-950/40"
                                      : "text-slate-300 hover:text-rose-600 hover:bg-rose-50 dark:text-slate-600 dark:hover:text-rose-400 dark:hover:bg-rose-950/40"
                                  }`}
                                >
                                  <UserMinus size={13} />
                                </button>
                              </span>
                            </p>
                            <p className="text-[10px] text-slate-400 truncate" title={fila.puesto}>
                              {fila.codigoMarcacion ? <span className="font-medium text-[#1c1e4d] dark:text-[#c9a892]">{fila.codigoMarcacion}</span> : <span className="text-amber-600 dark:text-amber-400">sin código</span>}
                              {fila.puesto ? ` · ${fila.puesto}` : ""}
                            </p>
                            <select
                              value={grupoActual}
                              onChange={(e) => setGrupo(filaIdx, e.target.value)}
                              className="mt-1 w-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 text-[10px] text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-[#c9a892]"
                            >
                              <option value="">— Sin grupo —</option>
                              {GRUPOS_ESDOMED.map((g) => (
                                <option key={g} value={g}>{g}</option>
                              ))}
                            </select>
                            <select
                              value={isAdministrativo ? "Administrativo" : "Operativo"}
                              onChange={(e) => setJornada(filaIdx, e.target.value as "Administrativo" | "Operativo")}
                              title="Jornada de la persona: decide su meta de horas, aunque esté destacada en otro grupo"
                              aria-label={`Jornada de ${fila.nombre}`}
                              className="mt-1 w-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-md px-1.5 py-1 text-[10px] text-slate-600 dark:text-slate-300 focus:outline-none focus:ring-1 focus:ring-[#c9a892]"
                            >
                              <option value="Administrativo">Jornada administrativa</option>
                              <option value="Operativo">Jornada operativa</option>
                            </select>
                          </td>
                          {dias.map((d, diaIdx) => {
                            const celda = (fila.asignaciones[diaIdx] ?? "").trim();
                            const finde = iniciales[diaIdx] === "S" || iniciales[diaIdx] === "D";
                            const sugerido = sugerencias[diaIdx] === true;
                            // Marca de procedencia: permiso de trámite aprobado en este día.
                            const permiso = permisoDelDia(fila, diaIdx + 1);
                            const permisoCompleto = permiso && !permiso.parcial && celda.toUpperCase() === "PER";
                            const permisoParcial = permiso?.parcial && celda.toUpperCase() === permiso.codigoTurno;
                            return (
                              <td key={d} className={`p-0 text-center ${finde ? "bg-rose-50/40 dark:bg-rose-950/20" : ""}`}>
                                <button
                                  data-plan-cell="true"
                                  data-display-idx={displayIdx}
                                  data-dia-idx={diaIdx}
                                  onMouseDown={() => {
                                    const repetirEnCiclo = !isAdministrativo && Boolean(getHorario(celda));
                                    dragRef.current = {
                                      filaIdx,
                                      diaIdxOrigen: diaIdx,
                                      valor: celda,
                                      isDragging: true,
                                      cellsDragged: 0,
                                      undoGuardado: false,
                                      soloCasillasSugeridas: repetirEnCiclo,
                                    };
                                  }}
                                  onMouseEnter={() => {
                                    if (dragRef.current && dragRef.current.isDragging) {
                                      dragRef.current.cellsDragged++;
                                      if (dragRef.current.soloCasillasSugeridas) return;
                                      // El personal administrativo omite fines de semana y asuetos.
                                      const noLaboralAdmin = isAdministrativo && esDiaNoLaboralAdministrativo(anio, mes, d);
                                      if (!noLaboralAdmin) {
                                        if (!dragRef.current.undoGuardado) {
                                          registrarUndo();
                                          dragRef.current.undoGuardado = true;
                                        }
                                        setCelda(filaIdx, diaIdx, dragRef.current.valor, false);
                                      }
                                    }
                                  }}
                                  onMouseUp={() => aplicarArrastreCicloOperativo(filaIdx, diaIdx)}
                                  onDoubleClick={() => {
                                    if (dragRef.current && dragRef.current.cellsDragged > 0) return;
                                    setPicker({ filaIdx, diaIdx });
                                  }}
                                  onPaste={(event) => {
                                    const textoPegado = event.clipboardData.getData("text/plain");
                                    if (!textoPegado.trim()) return;
                                    event.preventDefault();
                                    pegarBloqueCodigos(textoPegado, { filaIdx, diaIdx });
                                  }}
                                  onCopy={(event) => {
                                    if (!celda) return;
                                    event.preventDefault();
                                    event.clipboardData.setData("text/plain", celda.toUpperCase());
                                  }}
                                  onKeyDown={(event) => {
                                    if (
                                      event.key === "ArrowUp" ||
                                      event.key === "ArrowDown" ||
                                      event.key === "ArrowLeft" ||
                                      event.key === "ArrowRight"
                                    ) {
                                      event.preventDefault();
                                      moverFocoCuadricula(displayIdx, diaIdx, event.key);
                                      return;
                                    }
                                    if (event.key !== "Backspace" && event.key !== "Delete") return;
                                    if (!celda) return;
                                    event.preventDefault();
                                    setCelda(filaIdx, diaIdx, "");
                                  }}
                                  title={
                                    permisoCompleto
                                      ? `Permiso de trámite aprobado (cubría el turno ${permiso.codigoTurno})`
                                      : permisoParcial
                                        ? `Permiso parcial de ${permiso.horas} h aprobado por trámite; el turno se conserva`
                                        : sugerido
                                          ? "Siguiente turno sugerido; usa flechas para moverte y doble clic para abrir el selector"
                                          : "Usa flechas para moverte; Backspace/Supr borra y doble clic abre el selector"
                                  }
                                  className={`w-9 h-8 text-[10px] font-bold tabular-nums transition-colors cursor-cell hover:ring-2 hover:ring-blue-400 focus:ring-2 focus:ring-blue-500 focus:outline-none hover:z-10 relative ${
                                    sugerido
                                      ? "bg-indigo-50 dark:bg-indigo-950/40 ring-2 ring-inset ring-indigo-400/70 dark:ring-indigo-500/50 text-indigo-400"
                                      : colorCelda(celda)
                                  }`}
                                >
                                  {celda ? celda.toUpperCase() : sugerido ? "•" : ""}
                                  {permisoParcial && (
                                    <span className="absolute top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-amber-500 dark:bg-amber-400" />
                                  )}
                                </button>
                              </td>
                            );
                          })}
                          <td className="px-2 py-1.5 text-center border-l border-slate-200 dark:border-slate-700 min-w-[70px]">
                            <span className="text-[13px] font-bold tabular-nums text-slate-800 dark:text-slate-100 block leading-none">{total}</span>
                            {metaValida && (
                              <div className="mt-1">
                                {dif === 0 ? (
                                  <span className="text-[9px] font-bold uppercase tracking-widest text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 px-1.5 py-0.5 rounded" title={`Meta: ${targetHoras} hrs`}>OK</span>
                                ) : dif > 0 ? (
                                  <span className="text-[9px] font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/30 px-1.5 py-0.5 rounded" title={`Excede meta (${targetHoras} hrs) por ${dif} hrs`}>+{dif} hrs</span>
                                ) : (
                                  <span className="text-[9px] font-bold text-amber-600 bg-amber-50 dark:bg-amber-950/30 px-1.5 py-0.5 rounded" title={`Faltan ${Math.abs(dif)} hrs para la meta (${targetHoras} hrs)`}>{dif} hrs</span>
                                )}
                              </div>
                            )}
                            {metaReducida && (
                              <span className="block mt-1 text-[9px] font-bold text-violet-600 bg-violet-50 dark:bg-violet-950/40 dark:text-violet-300 px-1 rounded" title={`Meta reducida a la mitad (${targetHoras} hrs) por periodo de vacaciones`}>META ½</span>
                            )}
                            {vac > 0 && (
                              <span
                                className={`block mt-1 text-[9px] font-semibold px-1 rounded ${
                                  vac !== 15
                                    ? "text-rose-700 bg-rose-100 dark:bg-rose-950/50 dark:text-rose-300 ring-1 ring-rose-300 dark:ring-rose-800"
                                    : "text-amber-500 bg-amber-50 dark:bg-amber-950/30"
                                }`}
                                title={vac !== 15 ? "Las vacaciones deben ser exactamente 15 días" : undefined}
                              >
                                {vac} VAC{vac !== 15 ? " ⚠" : ""}
                              </span>
                            )}
                          </td>
                        </tr>
                        {esFinDeGrupo && totalDelGrupo && renderFilaTotal(totalDelGrupo)}
                      </Fragment>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>
        </>
      )}

      {picker && filaActiva && (
        <CeldaPicker
          titulo={filaActiva.nombre}
          subtitulo={`${labelPeriodo(periodo)} · Día ${picker.diaIdx + 1} (${iniciales[picker.diaIdx]})`}
          valorActual={filaActiva.asignaciones[picker.diaIdx] ?? ""}
          onPasteCodigos={pegarBloqueCodigos}
          onSelect={(codigo) => {
            const restriccion = validarAsignacionPlan(
              filaActiva,
              picker.diaIdx + 1,
              codigo,
              anio,
              mes,
              prevPlanData,
            );
            if (restriccion) {
              setModalState({
                tipo: "error",
                titulo: "Asignación inválida",
                mensaje: restriccion,
              });
              setPicker(null);
              return;
            }
            setCelda(picker.filaIdx, picker.diaIdx, codigo);
            setPicker(null);
          }}
          onClose={() => setPicker(null)}
        />
      )}

      {/* Modal Genérico */}
      {modalState && (
        <DialogoPlan
          tono={modalState.tipo === "exito" ? "exito" : modalState.tipo === "error" ? "error" : "alerta"}
          titulo={modalState.titulo}
          ancho={modalState.mensaje.length > 260}
          acciones={
            <button
              onClick={() => setModalState(null)}
              className={`px-4 py-2 text-sm font-bold rounded-xl transition-colors text-white ${
                modalState.tipo === "exito" ? "bg-emerald-600 hover:bg-emerald-500" :
                modalState.tipo === "error" ? "bg-rose-600 hover:bg-rose-500" :
                "bg-amber-500 hover:bg-amber-400"
              }`}
            >
              Entendido
            </button>
          }
        >
          <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">{modalState.mensaje}</p>
        </DialogoPlan>
      )}

      {/* Modal de Confirmación */}
      {confirmState && (
        <DialogoPlan
          tono={confirmState.tipo === "peligro" ? "peligro" : "alerta"}
          titulo={confirmState.titulo}
          ancho={!!confirmState.avisos?.length || confirmState.mensaje.length > 260}
          acciones={
            <>
              <button
                onClick={() => { confirmState.onCancel?.(); setConfirmState(null); }}
                className="px-4 py-2 text-sm font-bold rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                {confirmState.textoCancelar ?? "Cancelar"}
              </button>
              <button
                onClick={() => { confirmState.onConfirm(); setConfirmState(null); }}
                className={`px-4 py-2 text-sm font-bold rounded-xl text-white transition-colors ${
                  confirmState.tipo === "peligro" ? "bg-rose-600 hover:bg-rose-500" : "bg-amber-500 hover:bg-amber-400"
                }`}
              >
                {confirmState.textoConfirmar}
              </button>
            </>
          }
        >
          <p className="text-sm text-slate-600 dark:text-slate-300 whitespace-pre-line">{confirmState.mensaje}</p>
          {!!confirmState.avisos?.length && (
            <ul className="mt-4 space-y-2.5">
              {confirmState.avisos.map((aviso, i) => (
                <li
                  key={i}
                  className="rounded-xl border border-amber-200 bg-amber-50/60 px-3.5 py-2.5 text-[13px] leading-5 text-slate-700 whitespace-pre-line dark:border-amber-900/50 dark:bg-amber-950/20 dark:text-slate-200"
                >
                  {aviso}
                </li>
              ))}
            </ul>
          )}
        </DialogoPlan>
      )}
    </div>
  );
}

const TONO_DIALOGO = {
  exito: { franja: "bg-emerald-50 border-emerald-100 dark:bg-emerald-950/30 dark:border-emerald-900/50", titulo: "text-emerald-800 dark:text-emerald-500" },
  error: { franja: "bg-rose-50 border-rose-100 dark:bg-rose-950/30 dark:border-rose-900/50", titulo: "text-rose-800 dark:text-rose-500" },
  peligro: { franja: "bg-rose-50 border-rose-100 dark:bg-rose-950/30 dark:border-rose-900/50", titulo: "text-rose-800 dark:text-rose-500" },
  alerta: { franja: "bg-amber-50 border-amber-100 dark:bg-amber-950/30 dark:border-amber-900/50", titulo: "text-amber-800 dark:text-amber-500" },
} as const;

/**
 * Aviso o confirmación del editor. Nunca pasa del alto de la pantalla: el texto
 * se desplaza por dentro y los botones quedan fijos abajo. Antes crecía con el
 * mensaje y, con muchas advertencias, "Guardar igual" quedaba fuera de vista.
 */
function DialogoPlan({ tono, titulo, ancho, acciones, children }: {
  tono: keyof typeof TONO_DIALOGO;
  titulo: string;
  /** Mensajes largos: cuadro más ancho para que se lean en menos líneas. */
  ancho: boolean;
  acciones: React.ReactNode;
  children: React.ReactNode;
}) {
  const estilo = TONO_DIALOGO[tono];
  const Icono = tono === "exito" ? Check : tono === "error" ? XCircle : tono === "peligro" ? Trash2 : AlertTriangle;
  const colorIcono = tono === "exito"
    ? "text-emerald-600 dark:text-emerald-400"
    : tono === "alerta" ? "text-amber-600 dark:text-amber-400" : "text-rose-600 dark:text-rose-400";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 dark:bg-slate-950/80 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        className={`flex max-h-[calc(100dvh-2rem)] w-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-in zoom-in-95 duration-200 ${ancho ? "max-w-xl" : "max-w-sm"}`}
      >
        <div className={`shrink-0 p-4 border-b ${estilo.franja}`}>
          <div className="flex items-center gap-2">
            <Icono className={`shrink-0 ${colorIcono}`} size={20} />
            <h3 className={`font-bold ${estilo.titulo}`}>{titulo}</h3>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-5">{children}</div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-slate-100 px-5 py-4 dark:border-slate-800">
          {acciones}
        </div>
      </div>
    </div>
  );
}

/**
 * Al lado de cada meta: si coincide con la programación de RRHH lo indica; si
 * no (plan guardado antes, borrador viejo o cambio a mano), ofrece usarla.
 */
function MetaProgramada({ actual, oficial, anio, onUsar }: {
  actual: number | "";
  oficial: number;
  anio: number;
  onUsar: () => void;
}) {
  if (actual === oficial) {
    return (
      <span
        className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-400"
        title={`Coincide con la programación de horas ${anio} de RRHH`}
      >
        <Check size={12} strokeWidth={2.5} /> RRHH {anio}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-300">
      RRHH {anio}: <strong className="tabular-nums">{oficial} h</strong>
      <button
        type="button"
        onClick={onUsar}
        className="rounded-md px-1.5 py-0.5 font-semibold text-blue-700 transition-colors hover:bg-blue-50 dark:text-cyan-300 dark:hover:bg-slate-800"
      >
        Usar
      </button>
    </span>
  );
}

function colorCelda(celda: string): string {
  const v = celda.trim().toUpperCase();
  if (!v) return "text-slate-300 dark:text-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800";
  if (getHorario(v)) return "bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/60";
  if (esMarcaEspecial(v)) {
    if (v === "VAC") return "bg-amber-100 text-amber-700 hover:bg-amber-200 dark:bg-amber-950 dark:text-amber-300";
    if (v === "INC") return "bg-rose-100 text-rose-700 hover:bg-rose-200 dark:bg-rose-950 dark:text-rose-300";
    if (v === "ASU") return "bg-emerald-100 text-emerald-700 hover:bg-emerald-200 dark:bg-emerald-950 dark:text-emerald-300";
    if (v === "MAT") return "bg-cyan-100 text-cyan-700 hover:bg-cyan-200 dark:bg-cyan-950 dark:text-cyan-300";
    // PER y LIC — tono neutro de la paleta institucional (charcoal).
    return "bg-slate-200 text-slate-700 hover:bg-slate-300 dark:bg-[var(--color-institutional-charcoal)] dark:text-slate-200";
  }
  return "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300";
}
