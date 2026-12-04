"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, Save, Search, X } from "lucide-react";
import { catalogoCriticoPorCampo } from "@/lib/catalogosCuidadosCriticos";
import {
  serviciosPorTipoMedico,
  SERVICIOS_UCI,
  SERVICIOS_UCIN,
  tipoMedicoCubreUciYUcin,
  TIPO_MEDICO_CRITICO_LABEL,
} from "@/lib/cuidadosCriticos";
import { cargarCIE10 } from "@/lib/cie10";
import { SERVICIOS_HOSPITALARIOS } from "@/lib/servicios";
import {
  anioParaFechaIngreso,
  completarAnioCorto,
  fechaFichaNoPermitida,
  limitesFechaFicha,
} from "@/lib/fechasCuidadosCriticos";
import {
  aplicarCalculosBasicos,
  aplicarValoresPorDefectoMatriz,
  CAMPOS_CIERRE_CUIDADOS_CRITICOS,
  camposBloqueadosPorPaciente,
  camposPendientesCierreCuidadosCriticos,
  datosAutomaticosPaciente,
  gruposMatrizPorTipo,
  MESES,
  normalizarDatosSiNoMatriz,
  normalizarValorSiNo,
  rangoFechaParaMes,
  VALOR_NO_REGISTRADO,
  valorNumericoEnteroComoTexto,
  valorComoTexto,
  type CampoMatrizCuidadosCriticos,
  type DatosMatrizCuidadosCriticos,
} from "@/lib/matrizCuidadosCriticos";
import { CIE10Combobox } from "@/components/ui/CIE10Combobox";
import type { DiagnosticoCIE, Paciente, TipoMedicoCuidadosCriticos } from "@/types";

interface Props {
  paciente: Paciente;
  tipo: TipoMedicoCuidadosCriticos;
  servicioEstancia: string;
  numeroEstancia: number;
  datosGuardados?: DatosMatrizCuidadosCriticos;
  saving: boolean;
  puedeEditarAutomaticos?: boolean;
  onSave: (datos: DatosMatrizCuidadosCriticos) => Promise<void>;
}

const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:disabled:bg-slate-800";
const CIE10_TEXT_SEPARATOR = " - ";
type MensajeFormulario = { tipo: "success" | "error"; texto: string };

function diagnosticoDesdeTexto(value: string): DiagnosticoCIE {
  const text = value.trim();
  const match = text.match(/^([A-Z][0-9][0-9](?:\.(?:[A-Z0-9]+|\*))?)\s+-\s+(.+)$/i);
  if (!match) return { codigo: "", descripcion: text };
  return { codigo: match[1].toUpperCase(), descripcion: match[2].trim() };
}

function textoDesdeDiagnostico(value: DiagnosticoCIE) {
  const codigo = value.codigo.trim();
  const descripcion = value.descripcion.trim();
  if (codigo && descripcion) return `${codigo}${CIE10_TEXT_SEPARATOR}${descripcion}`;
  return descripcion;
}

function valorRegistrado(value: unknown) {
  const text = valorComoTexto(value).trim();
  return Boolean(text) && text !== VALOR_NO_REGISTRADO;
}

function fusionarDatosAutomaticos(
  automaticos: DatosMatrizCuidadosCriticos,
  guardados?: DatosMatrizCuidadosCriticos,
): DatosMatrizCuidadosCriticos {
  const datos = { ...automaticos, ...guardados };

  // En pacientes fallecidos estos campos estan bloqueados y deben prevalecer
  // desde el expediente hospitalario, aunque la ficha vieja tenga "No registrado".
  (["fecha_de_muerte", "alta"] as const).forEach((key) => {
    if (valorRegistrado(automaticos[key]) && !valorRegistrado(datos[key])) {
      datos[key] = automaticos[key];
    }
  });

  return datos;
}

async function normalizarDiagnosticosCIE10(datos: DatosMatrizCuidadosCriticos, campos: CampoMatrizCuidadosCriticos[]) {
  const camposCie10 = campos.filter(campo => campo.tipo === "cie10");
  if (camposCie10.length === 0) return { datos, invalidos: [] as string[] };

  const catalogo = await cargarCIE10();
  const porCodigo = new Map(catalogo.map(entrada => [entrada.code.toUpperCase(), entrada]));
  const normalizados: DatosMatrizCuidadosCriticos = { ...datos };
  const invalidos: string[] = [];

  camposCie10.forEach(campo => {
    const texto = valorComoTexto(datos[campo.key]).trim();
    if (!texto || texto === VALOR_NO_REGISTRADO) return;

    const diagnostico = diagnosticoDesdeTexto(texto);
    const entrada = diagnostico.codigo ? porCodigo.get(diagnostico.codigo.toUpperCase()) : null;
    if (!entrada) {
      invalidos.push(campo.label);
      return;
    }

    normalizados[campo.key] = textoDesdeDiagnostico({
      codigo: entrada.code,
      descripcion: entrada.description,
    });
  });

  return { datos: normalizados, invalidos };
}

export function FichaMatrizCuidadosCriticos({ paciente, tipo, servicioEstancia, numeroEstancia, datosGuardados, saving, puedeEditarAutomaticos = false, onSave }: Props) {
  const grupos = useMemo(() => gruposMatrizPorTipo(tipo), [tipo]);
  const datosAutomaticos = useMemo(() => datosAutomaticosPaciente(paciente), [paciente]);
  const datosIniciales = useMemo(() => fusionarDatosAutomaticos(datosAutomaticos, datosGuardados), [datosAutomaticos, datosGuardados]);
  const [paso, setPaso] = useState(0);
  const [datos, setDatos] = useState<DatosMatrizCuidadosCriticos>(() => datosIniciales);
  const [message, setMessage] = useState<MensajeFormulario | null>(null);
  const datosCalculados = aplicarCalculosBasicos(fusionarDatosAutomaticos(datosAutomaticos, datos));
  const datosParaPorcentaje = datosGuardados ? aplicarValoresPorDefectoMatriz(datosCalculados, tipo) : datosCalculados;
  const camposBloqueados = camposBloqueadosPorPaciente(paciente);
  const camposPendientesCierre = useMemo(
    () => new Set(camposPendientesCierreCuidadosCriticos(datosCalculados).map(campo => campo.key)),
    [datosCalculados],
  );

  const grupo = grupos[paso];
  const todosLosCampos = grupos.flatMap(item => item.campos);
  const campoCompleto = (campo: CampoMatrizCuidadosCriticos) => {
    const valor = valorComoTexto(datosParaPorcentaje[campo.key]).trim();
    if (valor) return true;
    const alta = valorComoTexto(datosParaPorcentaje.alta).trim();
    return alta !== "FALLECIDO" && (campo.key === "fecha_de_muerte" || campo.key === "muerte_48_horas");
  };
  const camposPendientes = todosLosCampos.filter(campo => !campoCompleto(campo));
  const completados = todosLosCampos.length - camposPendientes.length;
  const porcentaje = Math.round((completados / todosLosCampos.length) * 100);

  const guardar = async () => {
    setMessage(null);
    const datosSiNoNormalizados = normalizarDatosSiNoMatriz(datosCalculados, todosLosCampos);
    const { datos: datosValidados, invalidos } = await normalizarDiagnosticosCIE10(datosSiNoNormalizados, todosLosCampos);
    if (invalidos.length > 0) {
      setMessage({
        tipo: "error",
        texto: `Selecciona un diagnostico CIE-10 valido en: ${invalidos.slice(0, 4).join(", ")}${invalidos.length > 4 ? ` y ${invalidos.length - 4} mas` : ""}.`,
      });
      return;
    }

    const fechasMalas = todosLosCampos.filter(campo => campo.tipo === "date" && fechaFichaNoPermitida(
      valorComoTexto(datosValidados[campo.key]),
      valorComoTexto(datosGuardados?.[campo.key]),
    ));
    if (fechasMalas.length > 0) {
      const { min } = limitesFechaFicha();
      setMessage({
        tipo: "error",
        texto: `No se guardó. Revisa el año en: ${[...new Set(fechasMalas.map(campo => campo.label))].join(", ")}. Solo se aceptan fechas desde el año ${min.slice(0, 4)} hasta hoy.`,
      });
      return;
    }

    try {
      await onSave(datosValidados);
      setDatos(datosValidados);
      setMessage({ tipo: "success", texto: `Parte ${paso + 1} guardada correctamente.` });
    } catch {
      // La pantalla principal muestra el motivo específico del error.
    }
  };

  return (
    <section className="space-y-5 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold font-heading text-slate-900 dark:text-slate-100">
            Registro {numeroEstancia}: {paciente.apellidos}, {paciente.nombres}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            Exp. {paciente.expediente} · {servicioEstancia} · Cama {paciente.camaActual || "—"}
          </p>
        </div>
        <div className="min-w-48">
          <div className="flex justify-between text-xs text-slate-500">
            <span>Campos completados</span>
            <span>{completados}/{todosLosCampos.length} ({porcentaje}%)</span>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full rounded-full bg-blue-600 transition-all" style={{ width: `${porcentaje}%` }} />
          </div>
          {camposPendientes.length > 0 && (
            <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">
              Falta revisar: {camposPendientes.slice(0, 3).map(campo => campo.label).join(", ")}
              {camposPendientes.length > 3 ? ` y ${camposPendientes.length - 3} mas` : ""}.
            </p>
          )}
        </div>
      </header>

      <div className="grid gap-2 md:grid-cols-4">
        {grupos.map((item, index) => {
          const completosGrupo = item.campos.filter(campoCompleto).length;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setPaso(index)}
              className={`rounded-xl border p-3 text-left transition-colors ${paso === index ? "border-blue-500 bg-blue-50 dark:border-blue-700 dark:bg-blue-950" : "border-slate-200 hover:border-blue-300 dark:border-slate-700"}`}
            >
              <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100">{item.titulo}</span>
              <span className="mt-1 block text-xs text-slate-500">{completosGrupo}/{item.campos.length} completados</span>
            </button>
          );
        })}
      </div>

      <>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{grupo.titulo}</h3>
            <p className="mt-0.5 text-xs text-slate-500">{grupo.descripcion}</p>
          </div>

          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {grupo.campos.map(campo => (
              <CampoMatriz
                key={campo.key}
                campo={campo}
                tipoMedico={tipo}
                valor={datosCalculados[campo.key]}
                mesSeleccionado={valorComoTexto(datosCalculados.mes)}
                fechaGuardada={valorComoTexto(datosGuardados?.[campo.key])}
                bloqueado={camposBloqueados.has(campo.key)}
                puedeEditarAutomaticos={puedeEditarAutomaticos}
                destacarEgreso={Boolean(datosGuardados)}
                pendienteCierre={Boolean(datosGuardados) && camposPendientesCierre.has(campo.key)}
                onChange={value => setDatos(actual => ({ ...actual, [campo.key]: value }))}
              />
            ))}
          </div>

          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-5 dark:border-slate-800">
            <button
              type="button"
              disabled={paso === 0}
              onClick={() => setPaso(actual => actual - 1)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
            >
              <ChevronLeft size={16} /> Parte anterior
            </button>
            <div className="flex flex-wrap items-center gap-3">
              {message && (
                <span className={`inline-flex items-center gap-1.5 text-sm ${message.tipo === "error" ? "text-rose-700 dark:text-rose-300" : "text-green-700 dark:text-green-400"}`}>
                  {message.tipo === "error" ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
                  {message.texto}
                </span>
              )}
              <button
                type="button"
                onClick={guardar}
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
              >
                <Save size={16} /> {saving ? "Guardando..." : "Guardar esta parte"}
              </button>
              <button
                type="button"
                disabled={paso === grupos.length - 1}
                onClick={() => setPaso(actual => actual + 1)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300"
              >
                Parte siguiente <ChevronRight size={16} />
              </button>
            </div>
          </footer>
        </>
    </section>
  );
}

function normalizarBusquedaCatalogo(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function CampoMatriz({ campo, tipoMedico, valor, mesSeleccionado, bloqueado, puedeEditarAutomaticos, destacarEgreso, pendienteCierre, fechaGuardada, onChange }: { campo: CampoMatrizCuidadosCriticos; tipoMedico: TipoMedicoCuidadosCriticos; valor: unknown; mesSeleccionado?: string; bloqueado?: boolean; puedeEditarAutomaticos?: boolean; destacarEgreso?: boolean; pendienteCierre?: boolean; fechaGuardada?: string; onChange: (value: string) => void }) {
  const text = campo.tipo === "yesno" ? normalizarValorSiNo(valor) : valorComoTexto(valor);
  const [editandoNumero, setEditandoNumero] = useState(false);
  const esNumero = campo.tipo === "number";
  const campoEgreso = destacarEgreso && CAMPOS_CIERRE_CUIDADOS_CRITICOS.has(campo.key);
  const cierreSinDato = campoEgreso && (!text || text === VALOR_NO_REGISTRADO);
  const inputValue = esNumero && (!text || text === VALOR_NO_REGISTRADO)
    ? editandoNumero ? "" : "0"
    : text === VALOR_NO_REGISTRADO && (campo.tipo === "date" || campo.tipo === "time")
      ? ""
      : esNumero && !editandoNumero
        ? valorNumericoEnteroComoTexto(text)
        : text;
  const selectValue = text || VALOR_NO_REGISTRADO;
  const automatico = !puedeEditarAutomaticos && (campo.automatico || bloqueado);
  const esAutomaticoEditable = puedeEditarAutomaticos && (campo.automatico || bloqueado);
  const esFechaIngreso = campo.key === "fecha_ingreso_al_servicio" && campo.tipo === "date";
  const rangoFechaIngreso = esFechaIngreso && mesSeleccionado
    ? rangoFechaParaMes(mesSeleccionado, anioParaFechaIngreso(MESES.indexOf(mesSeleccionado), inputValue))
    : null;
  const limitesFecha = campo.tipo === "date" ? limitesFechaFicha() : undefined;
  // Solo con el año ya completo, para no avisar mientras se está escribiendo.
  const avisoFecha = limitesFecha && /^[1-9]\d{3,}-/.test(inputValue) && fechaFichaNoPermitida(inputValue, fechaGuardada);
  return (
    <label className={`${campo.tipo === "textarea" ? "md:col-span-2 xl:col-span-3" : ""} ${campoEgreso ? `rounded-xl border p-2 ${pendienteCierre || cierreSinDato ? "border-rose-300/80 bg-rose-50/60 dark:border-rose-700/80 dark:bg-rose-950/25" : "border-emerald-200/70 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20"}` : ""}`}>
      <span className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
        {campo.label}
        {esAutomaticoEditable && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-300">ADMIN</span>}
        {automatico && <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800">AUTOMÁTICO</span>}
      </span>
      {rangoFechaIngreso && (
        <span className="mb-1.5 block text-[11px] text-slate-400">Debe caer dentro de {mesSeleccionado}.</span>
      )}
      {campo.tipo === "cie10" ? (
        <CIE10Combobox
          value={diagnosticoDesdeTexto(text)}
          disabled={automatico}
          placeholder="Buscar diagnóstico CIE-10 por nombre o código..."
          onChange={diagnostico => onChange(textoDesdeDiagnostico(diagnostico))}
        />
      ) : campo.tipo === "servicioCritico" ? (
        <ServicioCriticoCombobox
          value={text}
          tipoMedico={tipoMedico}
          disabled={automatico}
          onChange={onChange}
        />
      ) : campo.tipo === "servicioHospitalario" ? (
        <ServicioHospitalarioCombobox
          value={text}
          disabled={automatico}
          onChange={onChange}
        />
      ) : campo.tipo === "catalogoCritico" ? (
        <OpcionesCriticasCombobox
          value={text}
          opciones={catalogoCriticoPorCampo(campo.key)}
          disabled={automatico}
          placeholder="Escribe o elige una opcion..."
          onChange={onChange}
        />
      ) : campo.tipo === "textarea" ? (
        <textarea rows={2} value={text} disabled={automatico} onChange={event => onChange(event.target.value)} className={inputCls} />
      ) : campo.tipo === "yesno" ? (
        <select value={selectValue} disabled={automatico} onChange={event => onChange(event.target.value)} className={inputCls}>
          <option value={VALOR_NO_REGISTRADO} disabled hidden>{VALOR_NO_REGISTRADO}</option>
          <option value="SI">SI</option>
          <option value="NO">NO</option>
        </select>
      ) : campo.tipo === "select" ? (
        <select value={selectValue} onChange={event => onChange(event.target.value)} disabled={automatico} className={inputCls}>
          <option value={VALOR_NO_REGISTRADO}>{VALOR_NO_REGISTRADO}</option>
          {campo.opciones?.map(opcion => <option key={opcion} value={opcion}>{opcion}</option>)}
        </select>
      ) : (
        <input
          type={esNumero ? "text" : campo.tipo}
          inputMode={esNumero ? "numeric" : undefined}
          min={esNumero ? 0 : limitesFecha && (rangoFechaIngreso?.min ?? limitesFecha.min)}
          max={limitesFecha && (rangoFechaIngreso && rangoFechaIngreso.max < limitesFecha.max ? rangoFechaIngreso.max : limitesFecha.max)}
          step={esNumero ? "1" : undefined}
          value={inputValue}
          disabled={automatico}
          onFocus={event => {
            if (!esNumero) return;
            setEditandoNumero(true);
            event.currentTarget.select();
          }}
          onBlur={event => {
            if (esNumero) {
              setEditandoNumero(false);
              const valorIngresado = event.currentTarget.value.trim();
              onChange(valorIngresado ? valorNumericoEnteroComoTexto(valorIngresado) : "0");
              return;
            }
            const escrito = event.currentTarget.value;
            if (campo.tipo !== "date" || !escrito) return;
            const fecha = completarAnioCorto(escrito);
            // El rango se recalcula con el año ya completo.
            // Una fecha no permitida se deja como se escribió: se avisa y no se guarda,
            // en vez de cambiarla por otra sin que se note.
            const rango = esFechaIngreso && mesSeleccionado && !fechaFichaNoPermitida(fecha, fechaGuardada)
              ? rangoFechaParaMes(mesSeleccionado, anioParaFechaIngreso(MESES.indexOf(mesSeleccionado), fecha))
              : null;
            if (rango && fecha < rango.min) onChange(rango.min);
            else if (rango && fecha > rango.max) onChange(rango.max);
            else if (fecha !== escrito) onChange(fecha);
          }}
          onChange={event => {
            if (!esNumero) {
              onChange(event.target.value);
              return;
            }
            const value = event.target.value.replace(",", ".");
            if (/^\d*\.?\d*$/.test(value)) onChange(value);
          }}
          className={inputCls}
        />
      )}
      {avisoFecha && (
        <span className="mt-1 block text-[11px] font-semibold text-rose-600 dark:text-rose-400">
          Revisa el año: solo desde {limitesFecha.min.slice(0, 4)} hasta hoy.
        </span>
      )}
    </label>
  );
}

function ServicioHospitalarioCombobox({
  value,
  disabled,
  onChange,
}: {
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <OpcionesCriticasCombobox
      value={value}
      opciones={[...SERVICIOS_HOSPITALARIOS]}
      disabled={disabled}
      placeholder="Escribe o elige el servicio proveniente..."
      emptyText="Sin coincidencias. Elige un servicio del catalogo hospitalario."
      soloOpciones
      onChange={onChange}
    />
  );
}

function ServicioCriticoCombobox({
  value,
  tipoMedico,
  disabled,
  onChange,
}: {
  value: string;
  tipoMedico: TipoMedicoCuidadosCriticos;
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  const opciones = useMemo(() => serviciosPorTipoMedico(tipoMedico), [tipoMedico]);
  const mostrarGrupos = tipoMedicoCubreUciYUcin(tipoMedico);

  return (
    <OpcionesCriticasCombobox
      value={value}
      opciones={opciones}
      disabled={disabled}
      placeholder="Escribe o elige la unidad UCI / UCIN..."
      emptyText={`Sin coincidencias. Elige una unidad asignada a ${TIPO_MEDICO_CRITICO_LABEL[tipoMedico]}.`}
      groupBy={mostrarGrupos ? grupoServicioCritico : undefined}
      resumenOpciones={mostrarGrupos ? `${SERVICIOS_UCI.length} UCI + ${SERVICIOS_UCIN.length} UCIN disponibles` : undefined}
      onChange={onChange}
    />
  );
}

function grupoServicioCritico(servicio: string) {
  if ((SERVICIOS_UCIN as readonly string[]).includes(servicio)) return "UCIN";
  return "UCI";
}

function OpcionesCriticasCombobox({
  value,
  opciones,
  disabled,
  placeholder,
  emptyText = "Sin coincidencias.",
  soloOpciones = false,
  groupBy,
  resumenOpciones,
  onChange,
}: {
  value: string;
  opciones: string[];
  disabled?: boolean;
  placeholder: string;
  emptyText?: string;
  soloOpciones?: boolean;
  groupBy?: (opcion: string) => string;
  resumenOpciones?: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);
  const term = value === VALOR_NO_REGISTRADO ? "" : normalizarBusquedaCatalogo(value);
  const resultados = term
    ? opciones.filter(opcion => normalizarBusquedaCatalogo(opcion).includes(term))
    : opciones;
  const hasValue = Boolean(value);

  useEffect(() => {
    if (!open) return;
    const activeOption = listRef.current?.querySelector<HTMLElement>(`[data-option-index="${activeIndex}"]`);
    activeOption?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const seleccionar = (opcion: string) => {
    onChange(opcion);
    setOpen(false);
  };

  const moverSeleccion = (direccion: 1 | -1) => {
    if (resultados.length === 0) return;
    setActiveIndex(index => (index + direccion + resultados.length) % resultados.length);
  };

  return (
    <div className="relative">
      <Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input
        type="text"
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        onFocus={() => {
          setActiveIndex(0);
          setOpen(true);
        }}
        onChange={event => {
          onChange(event.target.value);
          setActiveIndex(0);
          setOpen(true);
        }}
        onKeyDown={event => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            moverSeleccion(1);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setOpen(true);
            moverSeleccion(-1);
          } else if (event.key === "Enter" && open && resultados[activeIndex]) {
            event.preventDefault();
            seleccionar(resultados[activeIndex]);
          } else if (event.key === "Escape") {
            event.preventDefault();
            setOpen(false);
          }
        }}
        onBlur={() => window.setTimeout(() => {
          if (soloOpciones && value && !opciones.some(opcion => opcion === value)) {
            const coincidenciaExacta = opciones.find(opcion => normalizarBusquedaCatalogo(opcion) === normalizarBusquedaCatalogo(value));
            const coincidenciaUnica = resultados.length === 1 ? resultados[0] : undefined;
            onChange(coincidenciaExacta ?? coincidenciaUnica ?? "");
          }
          setOpen(false);
        }, 150)}
        className={`${inputCls} pl-9 ${hasValue && !disabled ? "pr-9" : ""}`}
      />
      {hasValue && !disabled && (
        <button
          type="button"
          onMouseDown={event => {
            event.preventDefault();
            onChange("");
            setActiveIndex(0);
            setOpen(true);
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          aria-label="Limpiar campo"
        >
          <X size={13} />
        </button>
      )}
      {open && !disabled && (
        <div className="absolute left-0 right-0 z-50 mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
          {resultados.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-400">{emptyText}</div>
          ) : (
            <>
              <div className="border-b border-slate-100 px-3 py-2 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:text-slate-400">
                {resumenOpciones ?? `${resultados.length} opcion${resultados.length !== 1 ? "es" : ""} disponible${resultados.length !== 1 ? "s" : ""}`}
              </div>
              <ul ref={listRef} className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                {resultados.map((opcion, index) => {
                  const grupo = groupBy?.(opcion);
                  const grupoPrevio = index > 0 ? groupBy?.(resultados[index - 1]) : undefined;
                  return (
                    <li key={opcion}>
                      {grupo && grupo !== grupoPrevio && (
                        <div className="bg-slate-50 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wide text-blue-700 dark:bg-slate-950 dark:text-blue-300">
                          {grupo}
                        </div>
                      )}
                      <button
                        type="button"
                        data-option-index={index}
                        onMouseDown={event => {
                          event.preventDefault();
                          seleccionar(opcion);
                        }}
                        onMouseEnter={() => setActiveIndex(index)}
                        className={`w-full px-3 py-2.5 text-left text-sm leading-snug text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800 ${
                          index === activeIndex ? "bg-blue-50 text-blue-800 dark:bg-blue-950 dark:text-blue-200" : ""
                        }`}
                      >
                        {opcion}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
