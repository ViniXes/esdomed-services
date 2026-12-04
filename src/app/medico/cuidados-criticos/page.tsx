"use client";

import { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAt,
  updateDoc,
  where,
  endAt,
} from "@/lib/firestoreMeter";
import { Activity, AlertCircle, CheckCircle2, FileSpreadsheet, Search } from "lucide-react";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import {
  serviciosCanonicosCuidadosCriticos,
  servicioCanonicoCuidadosCriticos,
  servicioCoincideCuidadosCriticos,
  serviciosPorTipoMedico,
  tipoUnidadPorServicio,
  TIPO_MEDICO_CRITICO_LABEL,
} from "@/lib/cuidadosCriticos";
import {
  consultarFichasCuidadosCriticos,
  getFichasCuidadosCriticosCache,
  queryFichasServicios,
  suscribirPacientesCuidadosCriticos,
  unirFichas,
} from "@/lib/fichasCuidadosCriticosQueries";
import { anioFichaCuidadosCriticos, fechaCuidadosCriticos, fichaEnAnio } from "@/lib/fechasCuidadosCriticos";
import { ubicacionLabel } from "@/lib/servicios";
import { FichaMatrizCuidadosCriticos } from "@/components/cuidados-criticos/FichaMatrizCuidadosCriticos";
import {
  aplicarValoresPorDefectoMatriz,
  esValorRegistrado,
  fichaCerradaSinDiagnosticoEgresoCuidadosCriticos,
  MESES,
  valorComoTexto,
  type DatosMatrizCuidadosCriticos,
} from "@/lib/matrizCuidadosCriticos";
import type { FichaCuidadosCriticos, Paciente, TipoMedicoCuidadosCriticos } from "@/types";

const NUEVA_ESTANCIA = "nueva";
const inputCls = "w-full rounded-lg border border-slate-300 bg-slate-100 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100";

function toDate(value: unknown): Date | null {
  return fechaCuidadosCriticos(value);
}

function fichaEgresada(ficha: FichaCuidadosCriticos) {
  return ficha.estadoEstancia === "egresada"
    || esValorRegistrado(ficha.datos?.fecha_egreso_del_servicio)
    || ficha.datos?.alta === "FALLECIDO";
}

function ordenarFichas(fichas: FichaCuidadosCriticos[]) {
  return [...fichas].sort((a, b) => (toDate(a.creadoEn)?.getTime() ?? 0) - (toDate(b.creadoEn)?.getTime() ?? 0));
}

function servicioEnLista(servicio: string | null | undefined, servicios: string[]) {
  return servicios.some(asignado => servicioCoincideCuidadosCriticos(servicio, asignado));
}

function normalizarTextoBusqueda(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizarExpediente(valor: string): string {
  const limpio = valor.trim().toUpperCase().replace(/\s+/g, "");
  if (!limpio) return "";
  if (limpio.includes("-")) return limpio;
  const soloNumeros = limpio.replace(/\D/g, "");
  if (soloNumeros.length >= 4) return `${soloNumeros.slice(0, -2)}-${soloNumeros.slice(-2)}`;
  return limpio;
}

function candidatosExpediente(valor: string): string[] {
  const original = valor.trim().toUpperCase().replace(/\s+/g, "");
  const soloNumeros = original.replace(/\D/g, "");
  if (soloNumeros.length < 4) return [];
  const normalizado = normalizarExpediente(valor);
  return Array.from(new Set([original, normalizado].filter(Boolean))).slice(0, 10);
}

function capitalizarPalabras(value: string) {
  return value
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map(palabra => palabra.charAt(0).toUpperCase() + palabra.slice(1))
    .join(" ");
}

function prefijosNombreBusqueda(value: string) {
  const limpio = value.trim().replace(/\s+/g, " ");
  if (!/[a-záéíóúñ]/i.test(limpio)) return [];
  const palabras = limpio.split(" ").filter(Boolean);
  const candidatos = [
    limpio,
    palabras[0] ?? "",
    palabras.slice(0, 2).join(" "),
    palabras.slice(0, 3).join(" "),
  ].filter(prefijo => prefijo.length >= 3);
  const variantes = candidatos.flatMap(prefijo => [
    prefijo,
    prefijo.toUpperCase(),
    prefijo.toLowerCase(),
    capitalizarPalabras(prefijo),
  ]);
  return Array.from(new Set(variantes)).slice(0, 10);
}

function pacienteCoincideBusqueda(paciente: Paciente, term: string, expedientes: string[]) {
  if (expedientes.includes(paciente.expediente)) return true;
  return textoCoincideBusqueda(`${paciente.expediente} ${paciente.nombres} ${paciente.apellidos} ${paciente.servicioActual} ${paciente.camaActual ?? ""}`, term);
}

function textoCoincideBusqueda(texto: string, term: string) {
  const tokens = normalizarTextoBusqueda(term).split(/\s+/).filter(token => token.length >= 2);
  if (tokens.length === 0) return false;
  const normalizado = normalizarTextoBusqueda(`${texto} ${texto.replace(/-/g, "")}`);
  return tokens.every(token => normalizado.includes(token));
}

function mesMatrizDesdeDatos(datos?: DatosMatrizCuidadosCriticos) {
  const mesTexto = valorComoTexto(datos?.mes);
  const mesCatalogo = MESES.find(mes => normalizarTextoBusqueda(mes) === normalizarTextoBusqueda(mesTexto));
  if (mesCatalogo) return mesCatalogo;

  const fechaIngreso = valorComoTexto(datos?.fecha_ingreso_al_servicio);
  const match = fechaIngreso.match(/^\d{4}-(\d{1,2})-\d{1,2}$/);
  if (!match) return "";
  const mesIndex = Number(match[1]) - 1;
  return MESES[mesIndex] ?? "";
}

function fechaIngresoMatrizDesdeDatos(datos?: DatosMatrizCuidadosCriticos) {
  const valorFecha = datos?.fecha_ingreso_al_servicio;
  const texto = valorComoTexto(valorFecha).trim();
  const iso = texto.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (iso) {
    return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  }
  const latino = texto.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (latino) {
    const year = latino[3].length === 2 ? `20${latino[3]}` : latino[3];
    return `${year}-${latino[2].padStart(2, "0")}-${latino[1].padStart(2, "0")}`;
  }

  const fecha = fechaCuidadosCriticos(valorFecha);
  if (!fecha) return "";
  return [
    fecha.getFullYear(),
    String(fecha.getMonth() + 1).padStart(2, "0"),
    String(fecha.getDate()).padStart(2, "0"),
  ].join("-");
}

function detalleFichaDuplicadaMes(ficha: FichaCuidadosCriticos) {
  const ingreso = valorComoTexto(ficha.datos?.fecha_ingreso_al_servicio) || "sin fecha de ingreso";
  const servicio = servicioCanonicoCuidadosCriticos(ficha.servicio) || "servicio no registrado";
  const estado = fichaEgresada(ficha) ? "cerrada" : "activa";
  const creador = valorComoTexto(ficha.creadoPorNombre);
  return `${servicio} · ingreso ${ingreso} · ${estado}${creador ? ` · creada por ${creador}` : ""}`;
}

function estadoPacienteLabel(estado: Paciente["estado"]) {
  if (estado === "activo") return "Paciente ingresado";
  return estado.replaceAll("_", " ");
}

function pacienteDesdeFicha(ficha: FichaCuidadosCriticos, id: string): Paciente {
  const [apellidos = ficha.pacienteNombre, nombres = ""] = ficha.pacienteNombre.split(",").map(parte => parte.trim());
  const sexo = valorComoTexto(ficha.datos?.sexo).toLowerCase();
  const fechaIngreso = fechaCuidadosCriticos(ficha.datos?.fecha_ingreso_al_servicio);
  const servicioFicha = servicioCanonicoCuidadosCriticos(ficha.servicio);
  return {
    id,
    expediente: ficha.pacienteExpediente,
    apellidos,
    nombres,
    genero: sexo === "femenino" ? "femenino" : sexo === "masculino" ? "masculino" : "otro",
    fechaIngreso: fechaIngreso ?? new Date(),
    establecimientoProcedencia: valorComoTexto(ficha.datos?.centro_de_procedencia),
    servicioIngreso: valorComoTexto(ficha.datos?.servicio_proveniente) || servicioFicha,
    servicioActual: servicioFicha,
    camaActual: ficha.cama ?? "",
    estado: ficha.datos?.alta === "FALLECIDO" ? "alta_fallecido" : fichaEgresada(ficha) ? "alta_vivo" : "activo",
    creadoEn: toDate(ficha.creadoEn) ?? new Date(),
    creadoPor: ficha.creadoPorId,
    creadoPorNombre: ficha.creadoPorNombre,
  };
}

function limpiarFichaUrl() {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  if (!url.searchParams.has("ficha")) return;
  url.searchParams.delete("ficha");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

export default function CuidadosCriticosMedicoPage() {
  const { user, profile } = useAuth();
  const tipoMedicoActivo: TipoMedicoCuidadosCriticos | null = profile?.role === "admin"
    ? "uci_ucin"
    : profile?.tipoMedico ?? null;
  const servicios = useMemo(() => tipoMedicoActivo ? serviciosPorTipoMedico(tipoMedicoActivo) : [], [tipoMedicoActivo]);
  const claveConsultaFichas = `medico-cuidados-criticos:${servicios.join("|")}`;
  const cacheInicialFichas = getFichasCuidadosCriticosCache(claveConsultaFichas);
  const [pacientes, setPacientes] = useState<Paciente[]>([]);
  const [pacientesHistoricos, setPacientesHistoricos] = useState<Paciente[]>([]);
  const [fichasBase, setFichasBase] = useState<FichaCuidadosCriticos[]>(() => ordenarFichas((cacheInicialFichas?.fichas ?? []).filter(ficha => servicioEnLista(ficha.servicio, servicios))));
  const [fichasBusqueda, setFichasBusqueda] = useState<FichaCuidadosCriticos[]>([]);
  const [pacientePrecargado, setPacientePrecargado] = useState<Paciente | null>(null);
  const [fichaUrlId, setFichaUrlId] = useState("");
  const [selectedId, setSelectedId] = useState("");
  const [selectedEstanciaId, setSelectedEstanciaId] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [servicioFiltro, setServicioFiltro] = useState("todos");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [consultadoEn, setConsultadoEn] = useState<Date | null>(() => cacheInicialFichas?.consultadoEn ?? null);
  const [consultandoFichas, setConsultandoFichas] = useState(false);
  const fichas = useMemo(() => unirFichas(fichasBase, fichasBusqueda), [fichasBase, fichasBusqueda]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    queueMicrotask(() => {
      setFichaUrlId(new URLSearchParams(window.location.search).get("ficha") ?? "");
    });
  }, []);

  useEffect(() => {
    if (!tipoMedicoActivo || servicios.length === 0) return;
    const clave = `medico-cuidados-criticos-pacientes:${servicios.join("|")}`;
    return suscribirPacientesCuidadosCriticos(clave, servicios, docs => {
      const ordenados = [...docs]
        .sort((a, b) => Number(b.estado === "activo") - Number(a.estado === "activo") || servicioCanonicoCuidadosCriticos(a.servicioActual).localeCompare(servicioCanonicoCuidadosCriticos(b.servicioActual)) || (a.camaActual ?? "").localeCompare(b.camaActual ?? "", undefined, { numeric: true }));
      setPacientes(ordenados);
    });
  }, [tipoMedicoActivo, servicios]);

  useEffect(() => {
    const cache = getFichasCuidadosCriticosCache(claveConsultaFichas);
    queueMicrotask(() => {
      setFichasBase(ordenarFichas((cache?.fichas ?? []).filter(ficha => servicioEnLista(ficha.servicio, servicios))));
      setConsultadoEn(cache?.consultadoEn ?? null);
    });
  }, [claveConsultaFichas, servicios]);

  const consultarFichasBase = async () => {
    if (!tipoMedicoActivo || servicios.length === 0 || consultandoFichas) return;
    setConsultandoFichas(true);
    try {
      const resultado = await consultarFichasCuidadosCriticos(claveConsultaFichas, [
        queryFichasServicios(servicios),
      ]);
      setFichasBase(ordenarFichas(resultado.fichas.filter(ficha => servicioEnLista(ficha.servicio, servicios))));
      setConsultadoEn(resultado.consultadoEn);
    } finally {
      setConsultandoFichas(false);
    }
  };

  useEffect(() => {
    const termino = busqueda.trim();
    const candidatos = candidatosExpediente(termino);
    const prefijosNombre = prefijosNombreBusqueda(termino);
    if (termino.length < 3 || (candidatos.length === 0 && prefijosNombre.length === 0)) {
      queueMicrotask(() => setPacientesHistoricos([]));
      return;
    }

    let activo = true;
    const timeout = window.setTimeout(async () => {
      try {
        const consultas = [
          ...(candidatos.length > 0
            ? [query(collection(db, "pacientes"), where("expediente", "in", candidatos), limit(10))]
            : []),
          ...prefijosNombre.flatMap(prefijo => [
            query(collection(db, "pacientes"), orderBy("apellidos"), startAt(prefijo), endAt(`${prefijo}\uf8ff`), limit(8)),
            query(collection(db, "pacientes"), orderBy("nombres"), startAt(prefijo), endAt(`${prefijo}\uf8ff`), limit(8)),
          ]),
        ];
        const snaps = await Promise.all(consultas.map(item => getDocs(item)));
        if (!activo) return;
        const pacientesEncontrados = new Map<string, Paciente>();
        snaps.forEach(snap => {
          snap.docs.forEach(item => {
            pacientesEncontrados.set(item.id, { id: item.id, ...item.data() } as Paciente);
          });
        });
        setPacientesHistoricos([...pacientesEncontrados.values()]
          .filter(paciente => pacienteCoincideBusqueda(paciente, termino, candidatos))
          .sort((a, b) => Number(b.estado === "activo") - Number(a.estado === "activo") || (toDate(b.actualizadoEn)?.getTime() ?? 0) - (toDate(a.actualizadoEn)?.getTime() ?? 0)));
      } catch {
        if (activo) setPacientesHistoricos([]);
      }
    }, 250);

    return () => {
      activo = false;
      window.clearTimeout(timeout);
    };
  }, [busqueda]);

  useEffect(() => {
    const expediente = busqueda.trim();
    if (expediente.length < 4 || !expediente.includes("-") || servicios.length === 0) {
      queueMicrotask(() => setFichasBusqueda([]));
      return;
    }

    let activo = true;
    const timeout = window.setTimeout(async () => {
      try {
        const serviciosConsulta = serviciosCanonicosCuidadosCriticos(servicios);
        const snap = await getDocs(query(
          collection(db, "fichas_cuidados_criticos"),
          where("pacienteExpediente", "==", expediente),
          where("servicio", "in", serviciosConsulta),
          limit(12)
        ));
        if (!activo) return;
        setFichasBusqueda(snap.docs
          .map(item => ({ id: item.id, ...item.data() } as FichaCuidadosCriticos))
          .filter(ficha => servicioEnLista(ficha.servicio, servicios)));
      } catch {
        if (activo) setFichasBusqueda([]);
      }
    }, 250);

    return () => {
      activo = false;
      window.clearTimeout(timeout);
    };
  }, [busqueda, servicios]);

  useEffect(() => {
    if (!fichaUrlId || fichas.some(item => item.id === fichaUrlId)) return;
    let activo = true;
    getDoc(doc(db, "fichas_cuidados_criticos", fichaUrlId))
      .then(snap => {
        if (!activo) return;
        if (!snap.exists()) {
          limpiarFichaUrl();
          setFichaUrlId("");
          return;
        }
        const ficha = { id: snap.id, ...snap.data() } as FichaCuidadosCriticos;
        setFichasBusqueda(prev => unirFichas(prev, [ficha]));
      })
      .catch(() => {
        if (!activo) return;
        limpiarFichaUrl();
        setFichaUrlId("");
      });
    return () => {
      activo = false;
    };
  }, [fichaUrlId, fichas]);

  useEffect(() => {
    if (!fichaUrlId) return;
    const ficha = fichas.find(item => item.id === fichaUrlId);
    if (!ficha) return;
    if (selectedId === ficha.pacienteId && selectedEstanciaId === ficha.id) {
      queueMicrotask(() => {
        limpiarFichaUrl();
        setFichaUrlId("");
      });
      return;
    }
    const pacienteId = ficha.pacienteId || `ficha:${ficha.id}`;
    queueMicrotask(() => {
      limpiarFichaUrl();
      setPacientePrecargado(pacienteDesdeFicha(ficha, pacienteId));
      setSelectedId(pacienteId);
      setSelectedEstanciaId(ficha.id ?? "");
      setBusqueda(ficha.pacienteExpediente);
      setServicioFiltro(servicioCanonicoCuidadosCriticos(ficha.servicio));
      setError("");
      setFichaUrlId("");
    });
  }, [fichaUrlId, fichas, selectedEstanciaId, selectedId]);

  useEffect(() => {
    if (!selectedId || pacientes.some(paciente => paciente.id === selectedId)) return;
    if (pacientePrecargado?.id === selectedId) return;
    let activo = true;
    getDoc(doc(db, "pacientes", selectedId))
      .then(snap => {
        if (activo && snap.exists()) setPacientePrecargado({ id: snap.id, ...snap.data() } as Paciente);
      })
      .catch(() => {
        if (activo) setPacientePrecargado(null);
      });
    return () => {
      activo = false;
    };
  }, [pacientePrecargado?.id, pacientes, selectedId]);

  const pacienteActivoSeleccionado = pacientes.find(paciente => paciente.id === selectedId || paciente.expediente === pacientePrecargado?.expediente);
  const selected = pacienteActivoSeleccionado
    ?? (pacientePrecargado?.id === selectedId ? pacientePrecargado : null);
  const selectedDesdeFichaGuardada = pacientePrecargado?.id === selectedId;
  const fichasPaciente = ordenarFichas(fichas.filter(ficha => {
    if (ficha.id === selectedEstanciaId) return true;
    if (selected?.expediente && ficha.pacienteExpediente === selected.expediente) return true;
    if (selectedDesdeFichaGuardada) return false;
    return ficha.pacienteId === selectedId;
  }));
  const fichaSeleccionada = selectedEstanciaId !== NUEVA_ESTANCIA
    ? fichasPaciente.find(ficha => ficha.id === selectedEstanciaId)
    : undefined;
  const tipoFormulario = tipoMedicoActivo
    ?? tipoUnidadPorServicio(fichaSeleccionada?.servicio ?? selected?.servicioActual)
    ?? "uci";
  const numeroEstancia = fichaSeleccionada
    ? fichasPaciente.findIndex(ficha => ficha.id === fichaSeleccionada.id) + 1
    : fichasPaciente.length + 1;

  const busquedaNormalizada = normalizarTextoBusqueda(busqueda);
  const debeBuscarOFiltrar = servicioFiltro === "todos" && busquedaNormalizada.length < 2;
  const fichasCoincidentes = busquedaNormalizada.length < 2
    ? []
    : fichas
        .filter(ficha => {
          if (servicioFiltro !== "todos" && !servicioCoincideCuidadosCriticos(ficha.servicio, servicioFiltro)) return false;
          return textoCoincideBusqueda(`${ficha.pacienteExpediente} ${ficha.pacienteNombre} ${ficha.servicio} ${ficha.cama ?? ""}`, busqueda);
        })
        .sort((a, b) => (toDate(b.actualizadoEn)?.getTime() ?? 0) - (toDate(a.actualizadoEn)?.getTime() ?? 0));
  const pacientesBase = [...pacientes];
  for (const paciente of pacientesHistoricos) {
    const yaIncluido = pacientesBase.some(item => (paciente.id && item.id === paciente.id) || item.expediente === paciente.expediente);
    if (!yaIncluido) pacientesBase.push(paciente);
  }

  const pacientesFiltrados = pacientesBase.filter(paciente => {
    const vieneDeBusquedaHistorica = pacientesHistoricos.some(item => (paciente.id && item.id === paciente.id) || item.expediente === paciente.expediente);
    if (debeBuscarOFiltrar) return false;
    if (servicioFiltro !== "todos" && !servicioCoincideCuidadosCriticos(paciente.servicioActual, servicioFiltro) && !vieneDeBusquedaHistorica) return false;
    const term = busquedaNormalizada;
    const coincide = !term || textoCoincideBusqueda(`${paciente.expediente} ${paciente.nombres} ${paciente.apellidos} ${paciente.servicioActual} ${paciente.camaActual ?? ""} ${ubicacionLabel(paciente.servicioActual, paciente.camaActual)}`, busqueda);
    if (!coincide) return false;
    const fichaActiva = fichas.find(ficha => ((ficha.pacienteId && ficha.pacienteId === paciente.id) || ficha.pacienteExpediente === paciente.expediente) && !fichaEgresada(ficha));
    const fichaGuardadaCoincidente = fichasCoincidentes.some(ficha => (ficha.pacienteId && ficha.pacienteId === paciente.id) || ficha.pacienteExpediente === paciente.expediente);
    return paciente.estado === "activo" || Boolean(fichaActiva) || !fichaGuardadaCoincidente;
  });
  const pacientesFiltradosIds = new Set(pacientesFiltrados.map(paciente => paciente.id).filter(Boolean));
  const pacientesFiltradosExpedientes = new Set(pacientesFiltrados.map(paciente => paciente.expediente));

  const fichasHistoricasFiltradas = busquedaNormalizada.length < 2
    ? []
    : fichasCoincidentes
        .filter(ficha => {
          const pacienteYaVisible = (ficha.pacienteId && pacientesFiltradosIds.has(ficha.pacienteId)) || pacientesFiltradosExpedientes.has(ficha.pacienteExpediente);
          return fichaCerradaSinDiagnosticoEgresoCuidadosCriticos(ficha) || !pacienteYaVisible;
        })
        .sort((a, b) => Number(fichaCerradaSinDiagnosticoEgresoCuidadosCriticos(b)) - Number(fichaCerradaSinDiagnosticoEgresoCuidadosCriticos(a)) || (toDate(b.actualizadoEn)?.getTime() ?? 0) - (toDate(a.actualizadoEn)?.getTime() ?? 0))
        .slice(0, 8);
  const totalResultadosBusqueda = pacientesFiltrados.length + fichasHistoricasFiltradas.length;

  const abrirFichaHistorica = (ficha: FichaCuidadosCriticos) => {
    const pacienteId = ficha.pacienteId || `ficha:${ficha.id}`;
    const paciente = pacienteDesdeFicha(ficha, pacienteId);
    limpiarFichaUrl();
    setFichaUrlId("");
    setPacientePrecargado(paciente);
    setSelectedId(pacienteId);
    setSelectedEstanciaId(ficha.id ?? "");
    setBusqueda(paciente.expediente);
    setServicioFiltro(servicioCanonicoCuidadosCriticos(paciente.servicioActual));
    setError("");
  };

  const seleccionarPaciente = async (paciente: Paciente) => {
    setError("");
    let fichasPacienteActuales = fichas.filter(ficha => ficha.pacienteId === paciente.id || ficha.pacienteExpediente === paciente.expediente);
    if (paciente.id && servicios.length > 0) {
      try {
        const serviciosConsulta = serviciosCanonicosCuidadosCriticos(servicios);
        const snap = await getDocs(query(
          collection(db, "fichas_cuidados_criticos"),
          where("pacienteId", "==", paciente.id),
          where("servicio", "in", serviciosConsulta),
          limit(20)
        ));
        const fichasRemotas = snap.docs.map(item => ({ id: item.id, ...item.data() } as FichaCuidadosCriticos));
        fichasPacienteActuales = unirFichas(fichasPacienteActuales, fichasRemotas).filter(ficha => servicioEnLista(ficha.servicio, servicios));
        setFichasBusqueda(prev => ordenarFichas(unirFichas(prev, fichasRemotas).filter(item => servicioEnLista(item.servicio, servicios))));
      } catch {
        // Si la consulta puntual falla, se conserva el flujo actual con las fichas ya cargadas.
      }
    }
    const estancias = ordenarFichas(fichasPacienteActuales);
    const activa = estancias.find(ficha => !fichaEgresada(ficha));
    limpiarFichaUrl();
    setFichaUrlId("");
    setPacientePrecargado(paciente);
    setSelectedId(paciente.id!);
    setSelectedEstanciaId(activa?.id ?? NUEVA_ESTANCIA);
    setError("");
  };

  const upsertFichaLocal = (ficha: FichaCuidadosCriticos) => {
    setFichasBase(prev => ordenarFichas(unirFichas(prev, [ficha]).filter(item => servicioEnLista(item.servicio, servicios))));
    setFichasBusqueda(prev => ordenarFichas(unirFichas(prev, [ficha]).filter(item => servicioEnLista(item.servicio, servicios))));
  };

  const guardarFicha = async (datos: DatosMatrizCuidadosCriticos) => {
    if (!user || !tipoMedicoActivo || !selected?.id) return;
    const nombreUsuario = profile?.nombre ?? user.email ?? "Usuario";
    if (!esValorRegistrado(datos.fecha_ingreso_al_servicio)) {
      const message = "Registra primero la FECHA INGRESO AL SERVICIO correspondiente a este registro UCI/UCIN.";
      setError(message);
      throw new Error(message);
    }
    const especialidad = valorComoTexto(datos.especialidad).trim();
    if (!servicioEnLista(especialidad, servicios)) {
      const message = "Selecciona una ESPECIALIDAD valida de las unidades asignadas a tu rol.";
      setError(message);
      throw new Error(message);
    }
    const tipoRegistroGuardar = tipoUnidadPorServicio(especialidad)
      ?? tipoUnidadPorServicio(fichaSeleccionada?.servicio ?? selected.servicioActual)
      ?? (tipoMedicoActivo === "ucin" ? "ucin" : "uci");
    const servicioFicha = servicioCanonicoCuidadosCriticos(especialidad || selected.servicioActual);

    setSaving(true);
    setError("");
    const estadoEstancia: FichaCuidadosCriticos["estadoEstancia"] = esValorRegistrado(datos.fecha_egreso_del_servicio) || datos.alta === "FALLECIDO"
      ? "egresada"
      : "activa";
    const datosParaGuardar = {
      ...aplicarValoresPorDefectoMatriz(datos, tipoRegistroGuardar),
      especialidad: servicioFicha,
    };
    let fichasPacienteActualizadas = fichasPaciente;
    try {
      const fichasPacienteSnap = await getDocs(query(
        collection(db, "fichas_cuidados_criticos"),
        where("pacienteExpediente", "==", selected.expediente),
        limit(50),
      ));
      const fichasRemotasPaciente = fichasPacienteSnap.docs
        .map(item => ({ id: item.id, ...item.data() } as FichaCuidadosCriticos))
        .filter(ficha => servicioEnLista(ficha.servicio, servicios));
      fichasPacienteActualizadas = ordenarFichas(unirFichas(fichasPaciente, fichasRemotasPaciente));
      setFichasBusqueda(prev => ordenarFichas(unirFichas(prev, fichasRemotasPaciente).filter(item => servicioEnLista(item.servicio, servicios))));
    } catch {
      // Si la consulta puntual falla, se conserva el flujo actual con las fichas ya cargadas.
    }
    if (!fichaSeleccionada?.id) {
      const pacienteDoc = await getDoc(doc(db, "pacientes", selected.id));
      if (!pacienteDoc.exists()) {
        const message = "No se puede crear el registro porque el expediente no existe en el sistema de pacientes.";
        setError(message);
        setSaving(false);
        throw new Error(message);
      }
    }
    const fechaIngresoSeleccionada = fechaIngresoMatrizDesdeDatos(datosParaGuardar);
    const duplicadasMismaFecha = fechaIngresoSeleccionada
      ? fichasPacienteActualizadas.filter(ficha =>
        ficha.id !== fichaSeleccionada?.id
        && ficha.pacienteExpediente === selected.expediente
        && fechaIngresoMatrizDesdeDatos(ficha.datos) === fechaIngresoSeleccionada
      )
      : [];
    if (!fichaSeleccionada?.id && duplicadasMismaFecha.length > 0) {
      const detalleDuplicadas = duplicadasMismaFecha
        .slice(0, 3)
        .map(detalleFichaDuplicadaMes)
        .join("\n");
      const continuar = window.confirm([
        `Advertencia: este paciente ya tiene ${duplicadasMismaFecha.length} registro${duplicadasMismaFecha.length === 1 ? "" : "s"} UCI/UCIN con la misma fecha de ingreso: ${fechaIngresoSeleccionada}.`,
        detalleDuplicadas ? `Registros encontrados:\n${detalleDuplicadas}` : "",
        "Si estas completando una ficha duplicada por error, cancela y abre el registro correcto. Si es una estancia real separada, puedes continuar.",
        "Deseas crear otra ficha de todas formas?",
      ].filter(Boolean).join("\n\n"));
      if (!continuar) {
        const message = "No se creo otra ficha porque ya existe un registro de este paciente con la misma fecha de ingreso.";
        setError(message);
        setSaving(false);
        throw new Error(message);
      }
    }
    const registroActivoExistente = fichasPacienteActualizadas.find(ficha => !fichaEgresada(ficha) && ficha.id !== fichaSeleccionada?.id);
    if (!fichaSeleccionada?.id && registroActivoExistente) {
      const message = "Este paciente ya tiene un registro activo. Cierra el registro actual antes de crear uno nuevo.";
      setError(message);
      setSaving(false);
      throw new Error(message);
    }
    if (!fichaSeleccionada?.id && duplicadasMismaFecha.length === 0) {
      const mesSeleccionado = mesMatrizDesdeDatos(datosParaGuardar);
      // Mismo mes de otro año no es un posible duplicado.
      const anioSeleccionado = anioFichaCuidadosCriticos({ datos: datosParaGuardar }) ?? new Date().getFullYear();
      const duplicadasMismoMes = mesSeleccionado
        ? fichasPacienteActualizadas.filter(ficha =>
          ficha.id !== fichaSeleccionada?.id
          && ficha.pacienteExpediente === selected.expediente
          && mesMatrizDesdeDatos(ficha.datos) === mesSeleccionado
          && fichaEnAnio(ficha, anioSeleccionado)
        )
        : [];

      if (duplicadasMismoMes.length > 0) {
        const detalleDuplicadas = duplicadasMismoMes
          .slice(0, 3)
          .map(detalleFichaDuplicadaMes)
          .join("\n");
        const continuar = window.confirm([
          `Advertencia: este paciente ya tiene ${duplicadasMismoMes.length} registro${duplicadasMismoMes.length === 1 ? "" : "s"} UCI/UCIN en ${mesSeleccionado} ${anioSeleccionado}.`,
          detalleDuplicadas ? `Registros encontrados:\n${detalleDuplicadas}` : "",
          "Si es una nueva estancia real, puedes continuar. Si solo ibas a completar una ficha existente, cancela y abre el registro ya guardado.",
          "Deseas crear otra ficha de todas formas?",
        ].filter(Boolean).join("\n\n"));
        if (!continuar) {
          const message = "No se creo otra ficha porque ya existe un registro de este paciente en el mes seleccionado.";
          setError(message);
          setSaving(false);
          throw new Error(message);
        }
      }
    }

    try {
      const fechaLocal = new Date();
      if (fichaSeleccionada?.id) {
        await updateDoc(doc(db, "fichas_cuidados_criticos", fichaSeleccionada.id), {
          tipoUnidad: tipoRegistroGuardar,
          estadoEstancia,
          servicio: servicioFicha,
          cama: selected.camaActual ?? "",
          datos: datosParaGuardar,
          actualizadoPorId: user.uid,
          actualizadoPorNombre: nombreUsuario,
          actualizadoEn: serverTimestamp(),
        });
        upsertFichaLocal({
          ...fichaSeleccionada,
          tipoUnidad: tipoRegistroGuardar,
          estadoEstancia,
          servicio: servicioFicha,
          cama: selected.camaActual ?? "",
          datos: datosParaGuardar,
          actualizadoPorId: user.uid,
          actualizadoPorNombre: nombreUsuario,
          actualizadoEn: fechaLocal,
        });
      } else {
        const fichaNueva = {
          tipoUnidad: tipoRegistroGuardar,
          estadoEstancia,
          pacienteId: selected.id,
          pacienteExpediente: selected.expediente,
          pacienteNombre: `${selected.apellidos}, ${selected.nombres}`,
          servicio: servicioFicha,
          cama: selected.camaActual ?? "",
          datos: datosParaGuardar,
          creadoPorId: user.uid,
          creadoPorNombre: nombreUsuario,
          creadoEn: serverTimestamp(),
          actualizadoPorId: user.uid,
          actualizadoPorNombre: nombreUsuario,
          actualizadoEn: serverTimestamp(),
        };
        const creada = await addDoc(collection(db, "fichas_cuidados_criticos"), fichaNueva);
        upsertFichaLocal({
          ...fichaNueva,
          id: creada.id,
          creadoEn: fechaLocal,
          actualizadoEn: fechaLocal,
        });
        setSelectedEstanciaId(creada.id);
      }
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "No se pudo guardar el registro.";
      setError(message);
      throw cause;
    } finally {
      setSaving(false);
    }
  };

  if (!tipoMedicoActivo) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          Tu usuario todavía no está clasificado como Médico UCI o Médico UCIN.
        </div>
      </div>
    );
  }

  const fichasConsultadas = Boolean(consultadoEn) || fichas.length > 0;
  const registrosGuardadosValor = fichasConsultadas ? fichas.length : "Sin consultar";
  const registrosActivosValor = fichasConsultadas ? fichas.filter(item => !fichaEgresada(item)).length : "Sin consultar";
  const creandoNuevaFicha = selectedEstanciaId === NUEVA_ESTANCIA && !fichaSeleccionada?.id;

  return (
    <div className="p-4 md:p-6 max-w-[1600px] mx-auto space-y-6">
      <header>
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-blue-200 bg-blue-50 dark:border-blue-900 dark:bg-blue-950">
            <Activity size={19} className="text-blue-600 dark:text-blue-400" />
          </div>
          <div>
            <h1 className="text-xl font-bold font-heading text-slate-900 dark:text-slate-100">Matriz de cuidados críticos</h1>
            <p className="text-xs text-slate-500">{TIPO_MEDICO_CRITICO_LABEL[tipoMedicoActivo]} · Una fila por cada estancia en UCI / UCIN</p>
          </div>
        </div>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat icon={<Activity size={18} />} label="Pacientes en mis unidades" value={pacientes.length} />
        <Stat icon={<FileSpreadsheet size={18} />} label="Registros guardados" value={registrosGuardadosValor} />
        <Stat icon={<CheckCircle2 size={18} />} label="Registros activos" value={registrosActivosValor} />
        <button
          type="button"
          onClick={consultarFichasBase}
          disabled={consultandoFichas || servicios.length === 0}
          className="rounded-xl border border-blue-200 bg-blue-50 p-4 text-left transition-colors hover:border-blue-300 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-blue-900 dark:bg-blue-950 dark:hover:border-blue-800 dark:hover:bg-blue-900"
        >
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-300">
            <Search size={18} />
            <span className="text-xs font-semibold">{consultandoFichas ? "Consultando..." : consultadoEn ? "Actualizar registros" : "Consultar registros"}</span>
          </div>
          <p className="mt-2 text-xs text-blue-700/80 dark:text-blue-200/80">
            {consultadoEn ? `Ultima: ${consultadoEn.toLocaleTimeString("es-SV", { hour: "2-digit", minute: "2-digit" })}` : "Sin consulta"}
          </p>
        </button>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="border-b border-slate-100 p-4 dark:border-slate-800">
          <h2 className="font-bold font-heading text-slate-900 dark:text-slate-100">Seleccionar paciente</h2>
          <div className="mt-3 grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(220px,280px)]">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={busqueda} onChange={event => setBusqueda(event.target.value)} placeholder="Buscar paciente, expediente, servicio o cama" className={`${inputCls} pl-9`} />
            </div>
            <select
              value={servicioFiltro}
              onChange={event => setServicioFiltro(event.target.value)}
              className={inputCls}
              aria-label="Filtrar pacientes por servicio asignado"
            >
              <option value="todos">Todos mis servicios</option>
              {servicios.map(servicio => (
                <option key={servicio} value={servicio}>{servicio}</option>
              ))}
            </select>
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            Mostrando solo pacientes de las unidades asignadas a {TIPO_MEDICO_CRITICO_LABEL[tipoMedicoActivo]}.
          </p>
        </div>
        <div className="grid max-h-64 gap-2 overflow-y-auto p-2 md:grid-cols-3 xl:grid-cols-4">
          {pacientesFiltrados.map(paciente => {
            const estancias = fichas.filter(ficha => ficha.pacienteId === paciente.id || ficha.pacienteExpediente === paciente.expediente);
            const fichaActiva = estancias.find(ficha => !fichaEgresada(ficha));
            return (
              <button
                key={paciente.id}
                type="button"
                onClick={() => void seleccionarPaciente(paciente)}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${selectedId === paciente.id ? "border-blue-400 bg-blue-50 dark:border-blue-700 dark:bg-blue-950" : "border-slate-200 hover:border-blue-300 dark:border-slate-700 dark:hover:border-blue-800"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-slate-900 dark:text-slate-100">{paciente.apellidos}, {paciente.nombres}</p>
                    <p className="mt-0.5 text-[11px] font-mono text-slate-500">Exp. {paciente.expediente}</p>
                  </div>
                  <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase ${paciente.estado === "activo" ? "bg-green-100 text-green-700 dark:bg-green-950 dark:text-green-300" : "bg-slate-100 text-slate-500 dark:bg-slate-800"}`}>{estadoPacienteLabel(paciente.estado)}</span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-500">{ubicacionLabel(servicioCanonicoCuidadosCriticos(paciente.servicioActual), paciente.camaActual)}</p>
                <p className={`mt-1 text-[11px] font-medium ${fichaActiva ? "text-green-600 dark:text-green-400" : "text-blue-600 dark:text-blue-400"}`}>
                  {fichaActiva
                    ? `Abrir registro activo - Ingreso ${valorComoTexto(fichaActiva.datos?.fecha_ingreso_al_servicio) || "No registrado"}`
                    : `Sin registro activo - ${estancias.length} registro${estancias.length !== 1 ? "s" : ""} guardado${estancias.length !== 1 ? "s" : ""}`}
                </p>
              </button>
            );
          })}
          {fichasHistoricasFiltradas.map(ficha => {
            const cerrada = fichaEgresada(ficha);
            const faltaDiagnosticoEgreso = fichaCerradaSinDiagnosticoEgresoCuidadosCriticos(ficha);
            const seleccionada = selectedEstanciaId === ficha.id;
            return (
              <button
                key={ficha.id}
                type="button"
                onClick={() => abrirFichaHistorica(ficha)}
                className={`rounded-lg border px-3 py-2 text-left transition-colors ${seleccionada ? "border-blue-400 bg-blue-50 dark:border-blue-700 dark:bg-blue-950" : faltaDiagnosticoEgreso ? "border-rose-300 bg-rose-50/70 hover:border-rose-400 dark:border-rose-800 dark:bg-rose-950/25 dark:hover:border-rose-700" : "border-slate-200 hover:border-blue-300 dark:border-slate-700 dark:hover:border-blue-800"}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="line-clamp-2 text-[13px] font-semibold leading-tight text-slate-900 dark:text-slate-100">{ficha.pacienteNombre}</p>
                    <p className="mt-0.5 text-[11px] font-mono text-slate-500">Exp. {ficha.pacienteExpediente}</p>
                  </div>
                  <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[9px] font-semibold uppercase ${faltaDiagnosticoEgreso ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300" : cerrada ? "bg-slate-100 text-slate-500 dark:bg-slate-800" : "bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300"}`}>
                    {faltaDiagnosticoEgreso ? "Falta egreso" : cerrada ? "Registro cerrado" : "Registro activo"}
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-slate-500">{ubicacionLabel(ficha.servicio, ficha.cama)}</p>
                <p className={`mt-1 text-[11px] font-medium ${faltaDiagnosticoEgreso ? "text-rose-700 dark:text-rose-300" : "text-blue-600 dark:text-blue-400"}`}>
                  {faltaDiagnosticoEgreso ? "Completar diagnostico de egreso" : "Abrir registro guardado"} - Ingreso {valorComoTexto(ficha.datos?.fecha_ingreso_al_servicio) || "No registrado"}
                </p>
              </button>
            );
          })}
          {selected && selectedEstanciaId && (
            <div className="col-span-full flex justify-end">
              <div className={`rounded-lg border px-3 py-2 text-left ${creandoNuevaFicha ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200" : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-200"}`}>
                <p className="text-[11px] font-semibold uppercase tracking-wide">
                  {creandoNuevaFicha ? "Creando nueva ficha" : "Editando registro existente"}
                </p>
                <p className="mt-1 text-[11px] leading-snug opacity-90">
                  {creandoNuevaFicha
                    ? "Al guardar se revisaran posibles duplicados por mes y fecha de ingreso."
                    : "Guardar aqui actualiza la ficha seleccionada; no crea otro registro."}
                </p>
              </div>
            </div>
          )}
          {totalResultadosBusqueda === 0 && !selectedEstanciaId && (
            <p className="col-span-full py-10 text-center text-sm text-slate-400">
              {debeBuscarOFiltrar
                ? "Busca por expediente, cama o nombre, o elige un servicio para cargar sus pacientes."
                : "No hay pacientes ni registros guardados que coincidan. Solo se pueden registrar expedientes existentes en el sistema."}
            </p>
          )}
        </div>
      </section>

      {/*
      <section className="hidden">
        <div className="flex flex-wrap items-end gap-3">
          <label className="min-w-64 flex-1">
            <span className="mb-1 block text-xs font-semibold text-slate-500">Abrir registro anterior</span>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={busquedaHistorica}
                onChange={event => setBusquedaHistorica(event.target.value)}
                placeholder="Buscar por expediente, paciente, servicio o cama..."
                className={`${inputCls} pl-9`}
              />
            </div>
          </label>
          <p className="max-w-xl text-xs text-slate-500">
            Usa esta búsqueda para abrir registros UCI/UCIN ya guardados, aunque el paciente ya no aparezca ingresado.
          </p>
        </div>
        {busquedaHistoricaNormalizada.length >= 2 && (
          <div className="mt-3 overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2">Expediente</th>
                  <th className="px-3 py-2">Paciente</th>
                  <th className="px-3 py-2">Ubicación</th>
                  <th className="px-3 py-2">Ingreso</th>
                  <th className="px-3 py-2 text-right">Acción</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {fichasHistoricasFiltradas.map(ficha => (
                  <tr key={ficha.id} className="text-slate-700 dark:text-slate-300">
                    <td className="px-3 py-2 font-mono">{ficha.pacienteExpediente}</td>
                    <td className="px-3 py-2">{ficha.pacienteNombre}</td>
                    <td className="px-3 py-2">{ubicacionLabel(ficha.servicio, ficha.cama)}</td>
                    <td className="px-3 py-2">{valorComoTexto(ficha.datos?.fecha_ingreso_al_servicio) || "No registrado"}</td>
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => abrirFichaHistorica(ficha)}
                        className="inline-flex rounded-lg border border-blue-200 px-3 py-1.5 text-[11px] font-semibold text-blue-600 hover:bg-blue-50 dark:border-blue-900 dark:text-blue-300 dark:hover:bg-blue-950"
                      >
                        Abrir
                      </button>
                    </td>
                  </tr>
                ))}
                {fichasHistoricasFiltradas.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-slate-400">No hay registros guardados que coincidan.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </section>
      */}
      {error && (
        <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          <AlertCircle size={16} className="mt-0.5 shrink-0" /> {error}
        </p>
      )}

      {selected && selectedEstanciaId ? (
        <FichaMatrizCuidadosCriticos
          key={`${selected.expediente}-${selectedEstanciaId}-${toDate(fichaSeleccionada?.actualizadoEn)?.getTime() ?? ""}`}
          paciente={selected}
          tipo={tipoFormulario}
          servicioEstancia={servicioCanonicoCuidadosCriticos(fichaSeleccionada?.servicio ?? selected.servicioActual)}
          numeroEstancia={numeroEstancia}
          datosGuardados={fichaSeleccionada?.datos}
          saving={saving}
          puedeEditarAutomaticos={profile?.role === "admin"}
          onSave={guardarFicha}
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 py-16 text-center text-sm text-slate-500 dark:border-slate-700">
          Selecciona un paciente para abrir o iniciar una estancia UCI / UCIN.
        </div>
      )}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400">{icon}<span className="text-xs font-medium text-slate-500">{label}</span></div>
      <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{value}</p>
    </div>
  );
}
