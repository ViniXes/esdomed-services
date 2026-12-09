export type UserRole = "medico" | "medico_licenciado_dimes" | "esdomed" | "asistente_esdomed" | "trabajo_social" | "psicologia" | "comite_lesiones" | "admin" | "enfermeria" | "rrhh" | "transporte" | "motorista" | "isbm_tecnico" | "isbm_supervisor" | "isbm_jefe" | "consulta_externa" | "agenda_ce" | "pantalla_ce" | "mensajes_ce" | "trabajo_social_ce";

// Roles del módulo Convenio ISBM (los datos del módulo viven en Supabase;
// ver src/lib/isbm/). El jefe tiene todos los permisos del módulo.
export const ISBM_ROLES: UserRole[] = ["isbm_tecnico", "isbm_supervisor", "isbm_jefe"];
export const esRolIsbm = (role?: UserRole) => !!role && ISBM_ROLES.includes(role);
export type TipoMedicoCuidadosCriticos = "uci" | "ucin" | "uci_ucin" | "jefe_uci_ucin";

// Tipo de baja de un usuario (ver UserProfile.baja). Catálogo y helpers en
// src/lib/bajaUsuarios.ts.
export type TipoBajaUsuario = "fallecimiento" | "retiro" | "traslado" | "otro";

export interface UserProfile {
  uid: string;
  email: string;
  username?: string;    // alias corto para iniciar sesión (único, en minúsculas)
  nombre: string;
  role: UserRole;
  servicio?: string;    // solo médicos — campo legacy (un servicio)
  servicios?: string[]; // solo médicos — multi-servicio (campo nuevo)
  tipoMedico?: TipoMedicoCuidadosCriticos; // médicos de cuidados críticos
  // Médico que además apoya al Comité de Lesiones Intencionales: ve el módulo
  // completo de /comite-lesiones desde su portal. Se marca POR PERSONA desde
  // /dashboard/usuarios (la API lo escribe; las reglas lo leen del perfil).
  apoyaComiteLesiones?: boolean;
  jvpm?: string;        // solo médicos — sello/firma
  dui?: string;         // solo médicos — documento único de identidad (########-#)
  codigoMarcacion?: string; // solo personal ESDOMED — llave para vincular su fila en el plan de horarios (ej. "C-043")
  puesto?: string;          // solo personal ESDOMED — cargo que aparece en el plan (ej. "TECNICO EN ...")
  generico?: boolean;       // cuenta compartida (ej. enfermería por servicio): pide el nombre real de quien actúa
  // Mi perfil (/mi-perfil, lib/cuenta.ts). La foto vive en Storage
  // `avatares/{uid}`; aquí va su URL de descarga (también en photoURL de Auth).
  // Las reglas dejan que la persona escriba en su propio documento SOLO
  // fotoUrl y preferencias (además de la aceptación de términos).
  fotoUrl?: string;
  preferencias?: { tema?: "claro" | "oscuro" };
  // Lo escribe /api/cuenta/sincronizar-correo cuando la persona confirma un
  // correo nuevo (el de Auth manda; `email` se iguala a él).
  correoActualizadoEn?: Date;
  // Último reinicio de la verificación en 2 pasos hecho por el admin (lo
  // escribe PATCH /api/usuarios/{uid} con { reiniciar2fa: true }).
  segundoFactorReiniciado?: { porId: string; porNombre: string; en: Date };
  // Solo en la lista de /api/usuarios (sale de Auth, no del documento).
  segundoFactor?: boolean;
  // Solo rol consulta_externa: estación de enfermería que atiende la cuenta
  // ("hematologia" | "oncologia" | "cardiologia" | "infectologia"; ver lib/consultaExterna/especialidades).
  estacionCE?: "hematologia" | "oncologia" | "cardiologia" | "infectologia";
  // Solo rol trabajo_social_ce: área de la trabajadora social de Consulta Externa.
  // Decide qué gestiones se le ofrecen primero; no bloquea las demás (se cubren entre sí).
  areaTSCE?: "cardiologia" | "hemato_onco";
  // Solo rol trabajo_social: consulta (sin registrar) lo de Trabajo Social de
  // Consulta Externa. Se marca POR PERSONA desde /dashboard/usuarios (lo escribe la API).
  supervisaTSCE?: boolean;
  // Marca por persona (pedido del usuario, 2026-12-01: Juan Carlos Miranda
  // gestiona los permisos de Benjamín Cardoza). uids a cuyo nombre puede
  // presentar trámites en Mis trámites; el trámite guarda `presentadoPor`.
  // La valida firestore.rules. Se escribe por script (no hay pantalla).
  gestionaTramitesDe?: string[];
  // Aceptación de los términos y condiciones de uso. Si la versión no coincide con
  // la vigente (TERMINOS_VERSION), se vuelve a pedir la aceptación al ingresar.
  terminosAceptados?: { version: string; fecha: Date };
  // Aceptación de los términos y condiciones específicos de la herramienta SIMMOW
  // (roles esdomed/asistente_esdomed/admin). Independiente de terminosAceptados:
  // se pide además, no en vez de, la primera vez que se entra a /dashboard/simmow.
  // Si la versión no coincide con TERMINOS_SIMMOW_VERSION, se vuelve a pedir.
  terminosSimmowAceptados?: { version: string; fecha: Date };
  // Baja del usuario (fallecimiento, retiro, traslado a otra institución).
  // Dar de baja NO borra nada: el documento y todo su historial (filas en planes
  // de trabajo, trámites, trazabilidad de quién hizo qué) se conservan. Lo que
  // cambia: la cuenta queda deshabilitada en Firebase Auth (no puede iniciar
  // sesión), y deja de aparecer en los listados de personal VIGENTE (roster al
  // crear un mes nuevo del plan, selectores de "quién lo hizo").
  // Ausente o true = vigente; false = dado de baja. Se escribe solo desde la API
  // de usuarios (firebase-admin), nunca desde el cliente.
  activo?: boolean;
  baja?: {
    fecha: string;            // fecha efectiva de la baja, "YYYY-MM-DD" (fecha calendario, sin hora)
    tipo?: TipoBajaUsuario;   // catálogo en src/lib/bajaUsuarios.ts; "fallecimiento" => "En memoria" en Personal de trabajo
    motivo?: string;          // texto libre, ej. "Fallecimiento"
    registradaPorId: string;
    registradaPorNombre: string;
    registradaEn: Date;
  };
  createdAt: Date;
}

// ============================================================================
// Autoregistro de médicos — solicitud pendiente de aprobación del admin
// ============================================================================
// Un médico se registra solo desde /registro-medico. Mientras no lo apruebe el
// admin, NO existe su documento en `usuarios` (sin rol = sin acceso) y su usuario
// de Firebase Auth queda deshabilitado. Los datos de la solicitud viven aquí
// (docId = uid del Auth user deshabilitado) hasta que se aprueba o se rechaza.
export interface RegistroMedicoPendiente {
  uid: string;          // = uid del usuario de Auth (deshabilitado) y docId
  nombre: string;       // NOMBRE COMPLETO EN MAYÚSCULAS
  dui: string;          // ########-#
  jvpm: string;         // número de junta — también se usa como username de login
  username: string;     // = jvpm normalizado (login)
  email: string;        // correo sintético {username}@medico.esdomed.local
  tipoMedico?: TipoMedicoCuidadosCriticos; // UCI/UCIN/ambos; ausente = médico general
  servicios: string[];  // servicios asignados
  creadoEn: Date;
}

// Resolución de una solicitud de autoregistro (aprobada o rechazada). Se guarda
// en `registros_medicos_historial` con id autogenerado para poder consultar el
// histórico de aceptaciones y rechazos.
export interface RegistroMedicoResuelto {
  id?: string;
  uid: string;          // uid original de la solicitud
  nombre: string;
  dui: string;
  jvpm: string;
  username: string;
  email: string;
  tipoMedico?: TipoMedicoCuidadosCriticos;
  servicios: string[];
  estado: "aprobado" | "rechazado";
  motivo?: string;      // solo en rechazos
  solicitadoEn?: Date;  // cuándo se registró el médico
  resueltoEn: Date;     // cuándo se resolvió
  resueltoPorId: string;
  resueltoPorNombre: string;
}

// ============================================================================
// Solicitud de creación de usuario SIS — formulario público y seguimiento admin
// ============================================================================
export type EstadoSolicitudUsuarioSis = "pendiente" | "en_proceso" | "creado" | "rechazado";

export interface SolicitudUsuarioSis {
  id?: string;
  institucion: string;
  nombre: string;
  tipoDocumento: "dui" | "pasaporte" | "carne_residencia";
  numeroDocumento: string;
  dui?: string | null; // compatibilidad con solicitudes creadas antes de este cambio
  correo: string;
  telefono: string;
  cargo: string;
  otroCargo?: string | null;
  numeroJunta?: string | null;
  yaTuvoUsuario: "si" | "no";
  especialidad: string;
  otraEspecialidad?: string | null;
  esResidente: "si" | "no";
  servicio: string;
  autorizadoPor: string;
  estado: EstadoSolicitudUsuarioSis;
  usuarioSis?: string | null;
  notaAdmin?: string | null;
  creadoEn: Date;
  actualizadoEn?: Date;
  estadoActualizadoEn?: Date;
  estadoActualizadoPorId?: string;
  estadoActualizadoPorNombre?: string;
  // Autoría inmutable de la creación efectiva del usuario en SIS. A diferencia
  // del último estado actualizado, estos campos no se modifican después.
  usuarioSisCreadoPorId?: string;
  usuarioSisCreadoPorNombre?: string;
  usuarioSisCreadoEn?: Date;
}

// ============================================================================
// Solicitudes de llave SIS — exclusivamente desde el portal médico
// ============================================================================
// La firma digital (.p12) se genera fuera de ESDOMED. Aquí se registra el
// pedido, su avance y el respaldo privado que solamente administra el rol admin.
export type EstadoSolicitudLlaveSis = "pendiente" | "en_proceso" | "llave_generada" | "entregada" | "rechazada";

export interface SolicitudLlaveSis {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  medicoJvpm?: string | null;
  medicoServicios: string[];
  tipo: "reposicion";
  estado: EstadoSolicitudLlaveSis;
  creadoEn: Date;
  actualizadoEn?: Date;
  estadoActualizadoPorId?: string;
  estadoActualizadoPorNombre?: string;
  notaAdmin?: string | null;
  llaveGeneradaPorId?: string;
  llaveGeneradaPorNombre?: string;
  llaveGeneradaEn?: Date;
  llaveSisEntregadaPorId?: string;
  llaveSisEntregadaPorNombre?: string;
  llaveSisEntregadaEn?: Date;
  llaveSisArchivoNombre?: string;
  llaveSisArchivoTamano?: number;
  llaveSisArchivoTipo?: string;
  llaveSisArchivoStoragePath?: string;
  llaveSisArchivoSubidoPorId?: string;
  llaveSisArchivoSubidoPorNombre?: string;
  llaveSisArchivoSubidoEn?: Date;
}

export type TipoAtencionCuidadosCriticos =
  | "evaluacion_ingreso"
  | "seguimiento_clinico"
  | "procedimiento"
  | "dispositivo"
  | "ventilacion"
  | "infeccion_cultivo"
  | "medicamento"
  | "estudio"
  | "evento_adverso"
  | "egreso";

export interface AtencionCuidadosCriticos {
  id?: string;
  tipoUnidad: TipoMedicoCuidadosCriticos;
  tipoAtencion: TipoAtencionCuidadosCriticos;
  pacienteId: string;
  pacienteExpediente: string;
  pacienteNombre: string;
  servicio: string;
  cama?: string;
  fechaAtencion: Date;
  resumen: string;
  detalle?: string;
  medicoId: string;
  medicoNombre: string;
  medicoJvpm?: string;
  creadoEn: Date;
}

// Solicitud del médico autor para que un admin borre una ficha cargada por error.
// Vive embebida en la ficha (no es una colección aparte) porque es 1 a 1 con ella
// y se resuelve borrando el documento completo (aprobada) o limpiando el estado
// (rechazada) — no hace falta historial fuera de la ficha misma.
export type EstadoSolicitudEliminacionFicha = "pendiente" | "rechazada";

export interface SolicitudEliminacionFicha {
  motivo: string;              // obligatorio — por qué se pide borrar
  solicitadoPorId: string;
  solicitadoPorNombre: string;
  solicitadoEn: Date;
  estado: EstadoSolicitudEliminacionFicha;
  resueltoPorId?: string;       // admin que rechazó (si aplica)
  resueltoPorNombre?: string;
  resueltoEn?: Date;
  notaRechazo?: string;
}

export interface FichaCuidadosCriticos {
  id?: string;
  tipoUnidad: TipoMedicoCuidadosCriticos;
  estadoEstancia?: "activa" | "egresada";
  pacienteId: string;
  pacienteExpediente: string;
  pacienteNombre: string;
  servicio: string;
  cama?: string;
  datos: Record<string, string | number>;
  creadoPorId: string;
  creadoPorNombre: string;
  creadoEn: Date;
  actualizadoPorId: string;
  actualizadoPorNombre: string;
  actualizadoEn: Date;
  solicitudEliminacion?: SolicitudEliminacionFicha;
}

export interface HistorialEliminacionCuidadosCriticos {
  id?: string;
  fichaId: string;
  tipoUnidad: TipoMedicoCuidadosCriticos;
  pacienteId: string;
  pacienteExpediente: string;
  pacienteNombre: string;
  servicio: string;
  cama?: string;
  estadoEstancia?: "activa" | "egresada" | "";
  solicitudEliminacion?: SolicitudEliminacionFicha | null;
  origen: "solicitud_medico" | "eliminacion_directa_admin";
  fichaSnapshot: FichaCuidadosCriticos;
  eliminadoPorId: string;
  eliminadoPorNombre: string;
  eliminadoEn: Date;
}

export interface ConfigIndicadoresCuidadosCriticos {
  id?: string;
  servicio: string;
  anio: number;
  mes: number;
  camasAsignadas: number;
  diasHabiles: number;
  actualizadoPorId?: string;
  actualizadoPorNombre?: string;
  actualizadoEn?: Date;
}

export type EstadoTraslado = "pendiente" | "en_revision" | "aprobado" | "rechazado";

// Reversión administrativa de una aprobación dada por error (solo rol admin):
// el traslado vuelve a "rechazado" (o a "pendiente" para reprocesarlo) y se
// deshace lo que la aprobación propagó a pacientes y fichas UCI/UCIN.
// Lo escribe POST /api/esdomed/traslados/{id}/revertir con firebase-admin.
export interface ReversionTraslado {
  estadoAnterior: "aprobado";
  estadoNuevo: "rechazado" | "pendiente";
  motivo: string;
  aprobadoPorId?: string | null;      // quién había aprobado por error
  aprobadoPorNombre?: string | null;
  aprobadoEn?: Date | null;
  porId: string;                      // admin que revirtió
  porNombre: string;
  en: Date;
  pacientesRestaurados: { expediente: string; pacienteId: string; ubicacionRestaurada: boolean }[];
  fichasReabiertas: string[];
  fichasNoReabiertas: { id: string; motivo: string }[];
}

export interface SolicitudTraslado {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  medicoServicio: string;
  medicoJvpm?: string;        // sello/firma del médico solicitante

  tipoTraslado?: "servicio_cama" | "interno" | "intercambio";
  
  pacienteNombre?: string;
  pacienteExpediente: string;
  
  pacienteBNombre?: string;
  pacienteBExpediente?: string;

  servicioOrigen: string;
  servicioDestino?: string;
  camaOrigen: string;
  camaDestino: string;
  motivoTraslado: string;
  estado: EstadoTraslado;
  creadoEn: Date;
  actualizadoEn: Date;
  revisadoPor?: string;       // uid del personal esdomed
  revisadoPorNombre?: string;
  notasEsdomed?: string;
  respuestaMedico?: string;   // respuesta del médico a una observación (estado en_revision)
  reversion?: ReversionTraslado; // presente si un admin revirtió una aprobación errónea
}

// ============================================================================
// Traslado a otro hospital — referencia externa (no es movimiento de cama interno)
// ============================================================================
// El médico solo elige el establecimiento destino + comentario opcional; ESDOMED
// recibe la notificación y confirma de recibido. Colección: traslados_externos.

export type EstadoTrasladoExterno = "pendiente" | "confirmado";

export interface TrasladoExterno {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  medicoServicio: string;
  medicoJvpm?: string;

  pacienteId?: string;            // doc id en /pacientes (si venía de un ingreso activo)
  pacienteNombre?: string;
  pacienteExpediente: string;
  servicioOrigen?: string;        // snapshot del ingreso al crear
  camaOrigen?: string;

  establecimientoDestino: string; // hospital al que se envía
  comentario?: string;            // opcional

  estado: EstadoTrasladoExterno;
  creadoEn: Date;
  actualizadoEn?: Date;

  revisadoPor?: string;           // uid del personal esdomed que confirmó
  revisadoPorNombre?: string;
  notasEsdomed?: string;          // observación opcional al confirmar
}

// ============================================================================
// Notificación CONAPINA / FGR — violencia o accidente de tránsito
// ============================================================================
// El médico detecta un paciente activo cuyo diagnóstico corresponde a un hecho
// de violencia o de tránsito y lo notifica; el comité lo recibe en su bandeja
// y acusa de recibido. Colección: notificaciones_conapina_fgr.
// El diagnóstico se toma del catálogo CIE-10; la nota cubre el caso en que el
// médico no encuentre el código exacto (uno de los dos es obligatorio).

// El flujo tiene DOS tiempos: el médico da el aviso a CONAPINA y/o la Fiscalía
// y lo registra aquí junto con la notificación (pendiente) → el comité lo recibe
// para dejarlo asentado (confirmado).
//
// Antes eran tres: el médico solo notificaba y era Psicología quien daba el
// aviso externo y lo asentaba. Se cambió porque quien avisa realmente es el
// médico tratante, así que los datos del aviso (instancia, sede, persona que lo
// recibió) se capturan de una vez en su formulario. El comité ya no asienta
// nada: solo recibe. Por eso el estado "avisado" desapareció.
export type EstadoNotificacionConapinaFgr = "pendiente" | "confirmado" | "anulado";
export type TipoCasoConapinaFgr = "violencia" | "accidente_transito" | "intento_suicida";
export type InstanciaAviso = "conapina" | "fiscalia" | "ambos";
export type CondicionPacienteAviso = "vivo" | "fallecido";

// De dónde sale el paciente de un caso de lesiones: de un INGRESO hospitalario
// (colección pacientes) o de una ATENCIÓN DE EMERGENCIA sin ingreso (colección
// atenciones_emergencia: el paciente egresó o falleció en emergencia sin llegar
// a un servicio). Ausente = ingreso (registros anteriores al 2026-09-07).
// Se llama `origenPaciente` en las tres colecciones del módulo (notificación,
// revisión, solicitud) porque `origen` ya significa otra cosa en la solicitud.
export type OrigenPacienteLesion = "ingreso" | "emergencia";

// Oficio de egreso escaneado. Lo adjunta el comité al caso ya recibido.
export interface OficioEgreso {
  url: string;
  nombre: string;
  subidoPorNombre: string;
  subidoEn: Date;
}

export interface NotificacionConapinaFgr {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  medicoServicio: string;
  medicoJvpm?: string;

  pacienteId?: string;            // doc id en /pacientes (null si el caso viene de emergencia)
  origenPaciente?: OrigenPacienteLesion;
  atencionEmergenciaId?: string | null; // doc id en /atenciones_emergencia (si origenPaciente = emergencia)
  pacienteNombre: string;
  pacienteExpediente: string;
  // Edad al momento de notificar (snapshot). Menor de 18 → también CONAPINA.
  pacienteEdad?: number | null;
  // Ubicación del paciente al notificar (snapshot). No se le piden al médico:
  // se toman del expediente. En una notificación diferida de un ingreso ya
  // cerrado la cama normalmente viene vacía.
  servicio: string;
  cama?: string;

  tipoCaso: TipoCasoConapinaFgr;
  // Cuándo ocurrió (o se detectó) el hecho. NO se acota por la fecha de ingreso:
  // en violencia y tránsito el hecho es anterior al ingreso casi siempre.
  fechaHecho: Date;
  diagnostico?: DiagnosticoCIE | null;  // lesión / diagnóstico clínico (S, T…)
  // Causa externa CIE-10 (V01–V99 tránsito, T74 / X85–Y09 agresiones). Va aparte
  // porque el diagnóstico principal suele ser la lesión, no el hecho.
  causaExterna?: DiagnosticoCIE | null;
  nota?: string | null;                 // detalle libre / diagnóstico sin código

  estado: EstadoNotificacionConapinaFgr;
  creadoEn: Date;
  actualizadoEn?: Date;

  revisadoPor?: string;           // uid del comité que la dio por recibida
  revisadoPorNombre?: string;
  revisadoEn?: Date;
  notasComite?: string | null;  // observación opcional al confirmar

  // ── El aviso externo, declarado por el médico al notificar ────────────────
  // Estas son las columnas del registro que audita el MINSAL. OJO: quien
  // "recibió el aviso" es la persona de CONAPINA / la Fiscalía, NO quien lo
  // recibe aquí en el portal (esa es revisadoPorNombre, del comité).
  // Son obligatorias: el formulario del médico no deja enviar sin ellas.
  avisoInstancia: InstanciaAviso;
  avisoFecha: Date;               // día en que se dio el aviso
  avisoRecibidoPor: string;       // nombre de quien lo recibió en la instancia
  avisoLugar: string;             // sede / lugar donde se dio
  // Dónde queda esa sede, con la división política vigente desde mayo de 2024
  // (lib/divisionPolitica). Obligatorios desde 2026-10-27; los avisos
  // anteriores no los traen.
  avisoDepartamento?: string;
  avisoMunicipio?: string;
  avisoObservacion?: string | null;
  // Condición del paciente al momento del aviso. NO se le pregunta al médico:
  // se deriva del expediente al enviar (el formulario ya lo relee para validar
  // que siga activo) y queda congelada, porque es lo que consta en el acta.
  condicionPaciente: CondicionPacienteAviso;

  // Oficios de egreso escaneados (los adjunta el comité al caso ya recibido).
  oficios?: OficioEgreso[];

  // Anulación por el propio médico (solo mientras nadie la haya recibido).
  anuladoPor?: string;
  anuladoPorNombre?: string;
  anuladoEn?: Date;
  motivoAnulacion?: string;
}

// ============================================================================
// Revisión de un ingreso candidato a lesión intencional
// ============================================================================
// El tamizaje por CIE-10 solo produce CANDIDATOS (todo traumatismo o
// intoxicación entra). el comité investiga cada uno y decide si el hecho fue
// accidente de tránsito, violencia o autoinfligido; si no lo fue, lo marca "no
// corresponde" y deja de aparecer como pendiente.
// Colección: revisiones_lesiones, con el id del INGRESO (docId de pacientes)
// como id del documento, para que un mismo expediente con dos ingresos se
// revise por separado.

export type ResultadoRevisionLesion = "corresponde" | "no_corresponde";

export interface RevisionLesion {
  id?: string;              // = pacienteId (docId del ingreso)
  pacienteId: string;
  expediente: string;
  pacienteNombre: string;
  fechaIngreso: Date;       // se copia para poder consultar por rango
  resultado: ResultadoRevisionLesion;
  categoria?: TipoCasoConapinaFgr | null;  // solo si corresponde
  observacion?: string | null;
  revisadoPor: string;
  revisadoPorNombre: string;
  revisadoEn: Date;
}

// ============================================================================
// Solicitud de notificación al área médica
// ============================================================================
// El comité detecta un caso SIN aviso (en el tamizaje de ingresos por lesión,
// o buscando un expediente activo concreto aunque su diagnóstico no sea de
// lesión) y lo difunde a TODOS los médicos: aparece en la bandeja del área
// CONAPINA/FGR del portal médico para que el tratante lo reconozca y lo
// notifique. Colección: solicitudes_notificacion_lesion.
//
// Se cierra sola: al enviarse una notificación CONAPINA/FGR del mismo
// expediente, las solicitudes pendientes de ese expediente pasan a
// "notificado" con el enlace a la notificación — venga el médico desde la
// bandeja o directo por "Nueva notificación".

export type EstadoSolicitudNotificacion = "pendiente" | "notificado" | "cancelado";
// De dónde salió el caso: del informe de ingresos por lesión o de una
// búsqueda directa de expediente (el diagnóstico puede no ser de lesión).
export type OrigenSolicitudNotificacion = "tamizaje" | "manual";

export interface SolicitudNotificacionLesion {
  id?: string;
  pacienteId?: string | null;     // docId del ingreso en /pacientes (null si viene de emergencia)
  origenPaciente?: OrigenPacienteLesion;
  atencionEmergenciaId?: string | null; // docId en /atenciones_emergencia (si origenPaciente = emergencia)
  expediente: string;             // la llave del cierre automático
  pacienteNombre: string;
  servicio?: string;              // ubicación al solicitar (snapshot)
  origen: OrigenSolicitudNotificacion;
  categoriaSugerida?: TipoCasoConapinaFgr | null;
  nota?: string | null;           // por qué lo pide el comité

  estado: EstadoSolicitudNotificacion;
  creadoPor: string;
  creadoPorNombre: string;
  creadoEn: Date;

  // Cierre: la escribió el médico que envió la notificación.
  notificacionId?: string;        // doc en notificaciones_conapina_fgr
  notificadoPor?: string;
  notificadoPorNombre?: string;
  notificadoEn?: Date;

  // Cancelación por el propio comité (solo mientras esté pendiente).
  canceladoPor?: string;
  canceladoPorNombre?: string;
  canceladoEn?: Date;
  motivoCancelacion?: string | null;
}

export type EstadoFallecido = "pendiente" | "confirmado";

export interface NotificacionFallecido {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  medicoJvpm?: string;
  medicoServicio: string;
  pacienteId?: string;          // doc id en /pacientes (solo si venía de un ingreso activo)
  // Origen del fallecido: "activo" = paciente hospitalizado; "emergencia" = falleció
  // en emergencia sin haber ingresado a un servicio (se toma de atenciones_emergencia).
  origen?: "activo" | "emergencia";
  atencionEmergenciaId?: string; // ref a la atención de emergencia (si origen=emergencia)
  pacienteNombre: string;
  pacienteExpediente: string;
  servicio: string;
  cama: string;
  fechaDefuncion: Date;
  causaMuerte?: string;
  estado: EstadoFallecido;
  creadoEn: Date;
  confirmadoEn?: Date;
  confirmadoPor?: string;
  confirmadoPorNombre?: string;
  // ESDOMED marca al confirmar si hay foto de DUI validada (vigente o vencido <1 año).
  duiValidado?: boolean;
  // Seguimiento de productividad ESDOMED
  digitaSimmow?: string;
  digitaSimmowEn?: Date;
  entregaCertificado?: string;
  entregaCertificadoEn?: Date;

  // ── Confirmación de LECTURA por Psicología / Trabajo Social ──
  // La registra el propio personal de esas áreas (FallecidosRevisionView).
  // El área (lecturaPorRol) sale del rol REAL del usuario que confirma, no de la
  // ruta, para que el badge nunca quede desfasado del nombre.
  lecturaPor?: string;          // nombre de quien confirmó haber leído
  lecturaPorUid?: string;
  lecturaPorRol?: UserRole;     // rol real del que confirmó (se muestra ts/psicología)
  lecturaEn?: Date;

  // ── Asignación / entrega del certificado por ESDOMED (NO es la lectura) ──
  // recibeDePs* son escritos por ESDOMED al asignar a quién de Psic./T.S. se le
  // entrega el certificado. Históricamente compartían sentido con la lectura;
  // ya están separados (recibeDePsRol es legacy: solo lo escribía el flujo viejo
  // de lectura, por eso sirve de respaldo para datos antiguos).
  recibeDePs?: string;          // nombre del receptor asignado por ESDOMED
  recibeDePsEn?: Date;
  recibeDePsRol?: "psicologia" | "trabajo_social";   // LEGACY: área de la lectura vieja
  recibeDePsUid?: string;       // uid del usuario asignado (set by ESDOMED)
  recibeDePsEntregadoPor?: string;   // nombre del ESDOMED que hizo la entrega
  recibeDePsEntregadoPorUid?: string;
  recibeDePsConfirmado?: boolean;
  recibeDePsConfirmadoEn?: Date;
  tramitaDefuncion?: string;
  tramitaDefuncionEn?: Date;
  // "resguardado" = resguardado en archivo interno: nadie reclamó el cuerpo
  // (desconocidos / fosa común). El certificado se archiva en ESDOMED, la
  // entrega física no aplica y el trámite puede cerrarse.
  estadoEntregaCertificado?: "pendiente" | "entregado" | "resguardado";
  // Fallecido privado de libertad: el certificado queda en custodia interna de
  // ESDOMED (no se entrega a nadie salvo requerimiento de la Fiscalía). Suprime
  // la alerta de certificado vencido y el conteo de pendientes.
  privadoDeLibertad?: boolean;
  // Dónde quedó físicamente el certificado en resguardo interno (privado de
  // libertad o "resguardado"). Obligatoria para cerrar esos trámites.
  ubicacionCertificado?: UbicacionCertificado | null;
  tipoCertificado?: "digital" | "manual";
  actualizoFieh?: boolean | string;
  familiarNombre?: string;
  familiarDui?: string;
  familiarTelefono?: string;
  familiarParentesco?: string;
  // Cierre de trámite
  tramiteCerrado?: boolean;
  tramiteCerradoPor?: string;
  tramiteCerradoEn?: Date;
  tramiteDesbloqueado?: boolean;
  tramiteDesbloqueadoPor?: string;
  tramiteDesbloqueadoEn?: Date;
  tramiteJustificacion?: string;
}

// Foto de la ubicación al momento de archivar (catálogo en ARCHIVO_RESGUARDO de
// lib/fallecidos): si el mueble o la gaveta cambian, lo ya archivado no se mueve.
export interface UbicacionCertificado {
  archivero: string;
  activoFijo: string;
  gaveta: number;
  carpeta: string;              // HNES-CDCI-{año de defunción}
  archivadoPor: string;         // operativo que lo archivó (nombre como snapshot)
  archivadoPorUid?: string | null;
  archivadoEn: Date;
  registradoPor?: string | null; // quien lo registró en la app
}

// ── Bitácora interna del caso (solo ESDOMED / admin) ──
// Subcolección notificaciones_fallecidos/{id}/bitacora. Comentarios y adjuntos
// (PDF/imágenes) que abonan al trámite. Va aparte del documento padre a propósito:
// el padre lo leen médicos, Psic./T.S., recepciones y productividad, y las reglas
// de la subcolección limitan la lectura a ESDOMED/admin. Entradas inmutables
// (creadoEn sellado con serverTimestamp); las borra su autor o un admin.
export interface AdjuntoBitacora {
  url: string;
  nombre: string;          // nombre original del archivo
  tipo: "pdf" | "imagen";
  tamano: number;          // bytes
  storagePath: string;     // ruta en Storage, para retirar el objeto al borrar la entrada
}

export interface EntradaBitacoraFallecido {
  id?: string;
  texto?: string;
  adjuntos?: AdjuntoBitacora[];   // hasta 5 por entrada
  autorUid: string;
  autorNombre: string;
  autorRol: UserRole;
  creadoEn: Date;
}

export type EstadoImpresion = "pendiente" | "impreso";

export interface SolicitudImpresion {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  medicoServicio: string;
  medicoJvpm?: string;
  pacienteExpediente?: string;
  descripcion: string;
  copias: number;

  pdfUrl?: string; // Legacy
  pdfNombre?: string; // Legacy
  archivos?: { url: string; nombre: string }[];

  estado: EstadoImpresion;
  creadoEn: Date;
  impresoPor?: string;
  impresoPorNombre?: string;
  impresoEn?: Date;
  entregadoA?: string; // Quién retiró la impresión (texto libre; puede no tener usuario, ej. internos)
}

// ============================================================================
// Anexo 5 — Comprobante para el paciente referido en el SIS
// ============================================================================

export type EstadoAnexo5 = "pendiente" | "emitido";

export interface SolicitudAnexo5 {
  id?: string;
  medicoId: string;
  medicoNombre: string;
  
  expediente?: string; // NEC del paciente; también aparece en el punto 1 del impreso

  fecha?: string; // Legado: reemplazado visualmente por la fecha automática de creadoEn
  nombrePaciente: string;
  referidoDe?: string; // Legado: los Anexos 5 nuevos ya no capturan este campo
  establecimientoReferencia: string;
  // Datos de la cita por RRI. Los completa posteriormente
  // Referencia, Retorno e Interconsulta; el médico solicitante no los captura.
  fechaHoraCita?: string;
  medicoAtendera?: string;
  especialidadAtencion?: string;
  especialidad: string;
  medicoRefiere: string; // Obligatorio; proviene del perfil o de un cambio manual explícito
  medicoRefiereFuente?: "perfil" | "manual";
  establecimientoQueRefiere: string;
  telefonoEstablecimiento: string;

  estado: EstadoAnexo5;
  creadoEn: Date;

  emitidoPor?: string;
  emitidoPorNombre?: string;
  emitidoEn?: Date;
}

// ============================================================================
// Incapacidades — constancias de hospitalización / incapacidad
// ============================================================================

// Estados:
//  - pendiente_medico: solo en reposiciones. ESDOMED cargó los datos del FIEH y
//    la asignó a un médico; falta que él complete días, tratamiento, etc.
//  - pendiente: lista para que ESDOMED la emita (flujo normal, o reposición ya
//    completada por el médico).
//  - emitida: ESDOMED la emitió e imprimió.
export type EstadoIncapacidad = "pendiente_medico" | "pendiente" | "emitida";
export type CondicionEgresoIncapacidad = "vivo" | "muerto";
export type OrigenIncapacidad = "hospitalizacion" | "emergencia" | "reposicion";

// Reposición de incapacidad: constancia de un egreso ANTERIOR al arranque de
// ESDOMED Services (23/06/2026), que no existe en /pacientes. ESDOMED la carga
// desde el FIEH (o a mano si solo hay escaneo), la asigna a un médico y este
// completa los datos clínicos; después sigue el circuito normal de emisión.
export interface ReposicionIncapacidad {
  creadaPorId: string;
  creadaPorNombre: string;
  asignadaEn: Date;               // última asignación / reasignación
  asignadaPorNombre?: string;     // quién hizo la última reasignación (si hubo)
  completadaEn?: Date;            // cuándo el médico completó los datos clínicos
  cargaManual: boolean;           // true = sin PDF digital (se tecleó todo)
  archivoNombre?: string;         // nombre del FIEH subido
  // Lo que decía el FIEH (digital o físico). fiehFechaIngreso es el ingreso
  // "original": fechaDesde puede cambiar si ESDOMED lo corrige desde el detalle,
  // y con este valor la corrección se puede mostrar y revertir.
  fiehFechaIngreso?: Date;
  fiehFechaEgreso?: Date;
  fiehServicio?: string;          // crudo del FIEH
  fiehMedicoAlta?: string;        // "Nombre del médico responsable del alta"
  fiehJvpm?: string;
}
// Continuación de una incapacidad vigente: al ingresar, el paciente ya estaba
// incapacitado por otra constancia que aún no terminaba. El período nuevo
// arranca el día siguiente a que termine la anterior (los patronos rechazan
// constancias traslapadas), la estancia ya cubierta no se cuenta otra vez y los
// días adicionales corren desde ese fin. Ingreso y alta se imprimen tal cual.
// Cálculo en calcularPeriodoIncapacidad (lib/incapacidades/helpers).
export interface ContinuacionIncapacidad {
  hastaAnterior: Date;            // último día cubierto por la incapacidad anterior
  desdeAnterior?: Date;
  incapacidadAnteriorId?: string; // ausente si la anterior no está en el sistema
  aplicadaPor: string;            // nombre de quien la aplicó (médico o ESDOMED)
  aplicadaEn: Date;
  // Aclaración (obligatoria cuando la aplica ESDOMED). No se imprime.
  aclaracion?: string;
}

export type InstitucionProvisional = "CRECER" | "CONFIA" | "INPEP" | "IPSFA" | "ISSS";
export type BancoDeposito = "Promerica" | "Atlantida";

// Datos personales para la constancia que se completan AL IMPRIMIR subiendo la
// Hoja de Identificación. NO se guardan en `personas` (el padrón queda intacto);
// viven solo en la incapacidad para que el documento salga completo.
export interface DatosConstancia {
  apellidos?: string;
  nombres?: string;
  genero?: Genero;
  dui?: string;
  numeroAfiliacion?: string;
  telefono?: string;
  otrosNumeros?: string;
  direccion?: string;
  municipio?: string;
  departamento?: string;
  ocupacion?: string;
  responsable?: ResponsablePaciente;
}

export interface SolicitudIncapacidad {
  id?: string;

  // ── Datos del médico solicitante (snapshot al crear) ──
  medicoId: string;
  medicoNombre: string;
  medicoJvpm?: string;       // "Número de Junta" → viene del UserProfile.jvpm
  medicoServicio: string;

  // ── Paciente (referencia + snapshot al crear) ──
  pacienteId?: string;       // doc id en /pacientes (ausente si origen = emergencia)
  pacienteExpediente: string;
  pacienteNombre: string;
  pacienteDui?: string;      // snapshot (emergencia trae DUI en la atención)
  pacienteGenero?: Genero;   // snapshot (para el recuadro de sexo de la constancia)

  // ── Origen: hospitalización (ingreso en /pacientes), emergencia (atención)
  //    o reposición (egreso anterior a la app, cargado por ESDOMED desde el FIEH) ──
  origen?: OrigenIncapacidad;
  atencionEmergenciaId?: string;
  reposicion?: ReposicionIncapacidad;
  // Datos personales completados al imprimir (Hoja de Identificación, ver arriba).
  datosConstancia?: DatosConstancia;

  // ── Datos del ingreso/cama (snapshot del paciente al crear) ──
  servicioPaciente: string;
  camaPaciente?: string;

  // ── Campos que llena el médico ──
  fechaAlta: Date;
  diasIncapacidad: number;
  fechaDesde: Date;          // primer día de incapacidad (default = fechaAlta)
  fechaHasta: Date;          // se calcula: fechaDesde + (diasIncapacidad - 1) días
  continuaDe?: ContinuacionIncapacidad; // inicia al terminar otra incapacidad vigente
  diagnosticoEgreso: string;
  tratamientoAlta: string;
  condicionEgreso: CondicionEgresoIncapacidad;
  recomendaciones?: string;
  seguimiento?: string;

  // ── Opcionales (raros) ──
  correoElectronico?: string;
  nombrePatrono?: string;
  pasaporte?: string;
  partidaNacimiento?: string;
  otroDocumento?: string;

  // ── Estado y emisión ──
  estado: EstadoIncapacidad;
  creadoEn: Date;

  // ── Llenado por ESDOMED al emitir ──
  institucionProvisional?: InstitucionProvisional;
  bancoDeposito?: BancoDeposito;
  emitidaPor?: string;        // uid ESDOMED
  emitidaPorNombre?: string;
  emitidaEn?: Date;
  fechaExpedicion?: Date;     // = emitidaEn pero como fecha solo (para el PDF)

  // ── Corrección ESDOMED: fecha de ingreso ──
  // Prevalece sobre la fecha de ingreso del paciente en el detalle y en la
  // constancia impresa. Vive solo en la incapacidad: NO toca /pacientes (censos,
  // estancias) ni los días de incapacidad que otorgó el médico.
  fechaIngresoCorregida?: Date;
  fechaIngresoCorregidaPor?: string;   // nombre del ESDOMED que corrigió
  fechaIngresoCorregidaEn?: Date;
  // Aclaración obligatoria al corregir: por qué se cambió la fecha. Solo se
  // muestra en la vista ESDOMED; no se imprime en la constancia.
  fechaIngresoAclaracion?: string;

  // ── Corrección ESDOMED: días otorgados por el médico ──
  // Corrige los días post-alta que otorgó el médico (en emergencia, el total
  // prescrito). Al guardar se recalculan diasIncapacidad y fechaHasta; el valor
  // original del médico se conserva para mostrarlo y poder revertir.
  diasMedicoOriginal?: number;
  diasCorregidosPor?: string;   // nombre del ESDOMED que corrigió
  diasCorregidosEn?: Date;
  // Aclaración obligatoria al corregir: por qué se cambiaron los días. Solo se
  // muestra en la vista ESDOMED; no se imprime en la constancia.
  diasAclaracion?: string;
}

// ============================================================================
// Altas Vivos — notificaciones de egreso de pacientes vivos
// ============================================================================

export type TipoAltaVivo = "domicilio" | "exigida" | "referido" | "fuga" | "in_extremis" | "deposito" | "suspendida";
export type EstadoNotificacionAlta = "pendiente" | "observada" | "deposito" | "suspendida" | "procesada" | "recibida" | "duplicada" | "revertida" | "rechazada";
export type MotivoObservacionAlta =
  | "cama_expediente"
  | "expediente_duplicado"
  | "no_subido_sis"
  | "otro";

export interface NotificacionAltaVivo {
  id?: string;

  notificadoPorId: string;
  notificadoPorNombre: string;
  notificadoPorRol: string;
  notificadoPorPersona?: string;  // nombre real escrito a mano cuando la cuenta es genérica (compartida)

  pacienteId: string;
  pacienteExpediente: string;
  pacienteNombre: string;
  servicio: string;
  cama: string;

  tipoAlta: TipoAltaVivo;
  notas?: string;

  estado: EstadoNotificacionAlta;
  creadoEn: Date;

  // Observacion de ESDOMED para correccion por Enfermeria/TS
  observacionEsdomedMotivo?: MotivoObservacionAlta;
  observacionEsdomedDetalle?: string | null;
  observadoPorId?: string;
  observadoPorNombre?: string;
  observadoEn?: Date;
  observacionAtendidaPorId?: string;
  observacionAtendidaPorNombre?: string;
  observacionAtendidaEn?: Date;

  // Modificado por TS
  modificadoPorId?: string;
  modificadoPorNombre?: string;
  modificadoPorRol?: UserRole | string;
  modificadoEn?: Date;

  // Rectificacion por Enfermeria antes del alta efectiva
  rectificacionUsada?: boolean;
  rectificadoPorId?: string;
  rectificadoPorNombre?: string;
  rectificadoEn?: Date;
  rectificacionAnterior?: {
    pacienteId: string;
    pacienteExpediente: string;
    pacienteNombre: string;
    servicio: string;
    cama: string;
    tipoAlta: TipoAltaVivo;
    notas?: string | null;
  };

  // Procesado por ESDOMED
  procesadoPorId?: string;
  procesadoPorNombre?: string;
  procesadoEn?: Date;

  // Digitación del egreso en SIMMOW (solo altas efectivas, estado "procesada").
  // Default al procesar: quien marca el alta efectiva; se puede indicar otra
  // persona en el modal o corregirse después (action "asignar_simmow" de la API).
  // Mismos nombres que en NotificacionFallecido para que productividad cuente igual.
  digitaSimmow?: string;
  digitaSimmowEn?: Date;

  // Reversión de un alta efectiva por ESDOMED (el paciente no se fue tras todo)
  revertidoPorId?: string;
  revertidoPorNombre?: string;
  revertidoEn?: Date;
  revertidoNota?: string | null;

  // Rechazo de la notificación por ESDOMED (cierre terminal: la notificación no
  // procede — nunca hubo alta que procesar). La nota del porqué es obligatoria.
  rechazadoPorId?: string;
  rechazadoPorNombre?: string;
  rechazadoEn?: Date;
  rechazoNota?: string;

  // Cierre administrativo por duplicidad
  duplicadoPorId?: string;
  duplicadoPorNombre?: string;
  duplicadoEn?: Date;
}

// ── Notificación de Altas (pre-alta) — log interno de Trabajo Social ──────────
// Registro diario de pacientes activos cuyo familiar fue notificado de que se
// irán de alta. Control interno de TS; no involucra a otros roles.

// Estado de la NOTIFICACIÓN (fase 1): ¿se logró avisar a la familia?
export type EstadoPrealta =
  | "notificado"
  | "pendiente"
  | "no_responde";  // N/R

// Resultado de la CONFIRMACIÓN (fase 2, el día del alta): ¿qué pasó realmente?
// Es una fase distinta de la notificación; se registra en el módulo Confirmación de Alta.
export type ResultadoConfirmacion =
  | "por_confirmar"
  | "confirmada"
  | "suspendida"   // se descompensó / el médico decide que no está apto; sin nueva fecha
  | "deposito";    // de alta pero sin quién lo retire; se reprograma a otra fecha

export interface NotificacionPrealta {
  id?: string;
  fecha: string;                  // YYYY-MM-DD (día del reporte)

  // Paciente (snapshot del paciente activo)
  pacienteId: string;
  pacienteExpediente: string;
  pacienteNombre: string;         // "apellidos, nombres"
  genero: Genero;
  servicio: string;
  cama?: string;
  edad?: number;                  // calculada de fechaNacimiento o capturada
  observacionesPaciente?: string; // notas tipo "8° reingreso", "cuenta con teléfono"

  // Familiar notificado
  familiarNombre?: string;
  observacionesFamiliar?: string; // autorizaciones, contactos de emergencia, etc.

  estado: EstadoPrealta;
  horaNotificacion?: Date;        // hora a la que se notificó (default: creadoEn)

  // Confirmación (fase 2 — el día del alta). undefined ⇒ aún "por_confirmar".
  confirmacion?: ResultadoConfirmacion;
  motivoConfirmacion?: string;
  reprogramadaA?: string;         // YYYY-MM-DD — nueva fecha cuando el resultado es "deposito"
  reprogramadaDe?: string;        // id de la prealta origen (en la copia reprogramada)
  confirmadoEn?: Date;
  confirmadoPorId?: string;
  confirmadoPorNombre?: string;

  creadoEn: Date;
  creadoPorId: string;
  creadoPorNombre: string;
  actualizadoEn?: Date;
  actualizadoPorId?: string;
  actualizadoPorNombre?: string;
}

// ============================================================================
// Pacientes — gestión de pacientes hospitalizados
// ============================================================================

export type EstadoPaciente =
  | "activo"            // hospitalizado actualmente
  | "alta_vivo"         // egreso vivo a domicilio o referido
  | "alta_fallecido"    // egreso por defunción
  | "alta_voluntaria"
  | "fuga"
  | "in_extremis"       // egreso a domicilio a solicitud familiar/paciente
  | "referido";         // referido a otro hospital

export type CircunstanciaIngreso = "demanda_espontanea" | "emergencia" | "referido";
export type Genero = "masculino" | "femenino" | "otro";
export type AreaGeografica = "urbana" | "rural";

export interface DiagnosticoCIE {
  codigo: string;       // ej. "N18.5"
  descripcion: string;  // ej. "Enfermedad renal cronica etapa 5"
}

export interface ResponsablePaciente {
  nombre: string;
  parentesco?: string;
  documento?: string;
  telefono?: string;
  direccion?: string;
}

export interface MovimientoPaciente {
  fecha: Date;
  servicioOrigen: string;
  servicioDestino: string;
  camaOrigen?: string;
  camaDestino?: string;
  medicoMovimiento?: string;
  trasladoId?: string;  // ref a SolicitudTraslado si vino del módulo de traslados
  registradoPorNombre?: string;
}

// Datos personales del paciente — fuente de verdad en personas/{expediente}.
// El expediente es la llave estable de persona (único por paciente, nunca cambia).
// Estos mismos campos se replican como snapshot dentro de cada ingreso (Paciente)
// para que listados y búsquedas funcionen sin joins; la propagación de cambios se
// hace desde guardarPersona() en src/lib/pacientes/persona.ts.
export interface Persona {
  id?: string;              // == expediente (id del documento en personas)

  // Identidad
  expediente: string;       // llave estable de persona (único por paciente, nunca cambia)
  apellidos: string;
  nombres: string;
  fechaNacimiento?: Date;
  genero: Genero;
  estadoFamiliar?: string;
  dui?: string;
  numeroAfiliacion?: string;
  ocupacion?: string;
  nacionalidad?: string;

  // Domicilio
  direccion?: string;
  municipio?: string;
  departamento?: string;
  canton?: string;
  area?: AreaGeografica;
  telefono?: string;
  otrosNumeros?: string;

  // Responsable
  responsable?: ResponsablePaciente;

  // Del reporte SIS "Expedientes creados" (Consulta Externa). No es un campo del
  // formulario de ingreso: la importación de ingresados no lo toca.
  nombreMadre?: string;
  // "sis_expedientes_creados_ce" si la persona entró al padrón por ese reporte.
  origen?: string;

  // Metadata
  creadoEn?: Date;
  actualizadoEn?: Date;
  actualizadoPor?: string;
}

// Documento de un INGRESO (colección pacientes/{id}). Contiene un snapshot de los
// datos personales (ver Persona) + los datos clínicos/del ingreso y movimientos,
// que sí pertenecen a este ingreso concreto.
export interface Paciente {
  id?: string;

  // Identidad — snapshot de personas/{expediente}
  expediente: string;       // llave estable de persona (único por paciente, nunca cambia)
  apellidos: string;
  nombres: string;
  fechaNacimiento?: Date;
  genero: Genero;
  estadoFamiliar?: string;
  dui?: string;
  numeroAfiliacion?: string;
  ocupacion?: string;
  nacionalidad?: string;

  // Domicilio
  direccion?: string;
  municipio?: string;
  departamento?: string;
  canton?: string;
  area?: AreaGeografica;
  telefono?: string;
  otrosNumeros?: string;

  // Responsable
  responsable?: ResponsablePaciente;

  // Ingreso
  establecimientoProcedencia?: string;
  circunstanciaIngreso?: CircunstanciaIngreso;
  fechaIngreso: Date;
  servicioIngreso: string;
  medicoIngresoNombre?: string;
  diagnosticoIngreso?: DiagnosticoCIE;
  // Último diagnóstico conocido del reporte (se actualiza en cada importación;
  // puede diferir del de ingreso a medida que avanza la estancia).
  ultimoDiagnostico?: DiagnosticoCIE;

  // Ubicación actual
  servicioActual: string;
  camaActual?: string;

  // Movimientos (ruta de traslados)
  movimientos?: MovimientoPaciente[];

  // Estado vital / egreso
  estado: EstadoPaciente;
  fechaEgreso?: Date;
  diasEstancia?: number;
  diagnosticoEgreso?: DiagnosticoCIE;
  diagnosticosComplementarios?: DiagnosticoCIE[];
  causaExterna?: DiagnosticoCIE;
  procedimientos?: string[];
  medicoEgresoNombre?: string;
  medicoEgresoJvpm?: string;

  // Egreso provisional: ESDOMED procesó la notificación de alta y el paciente
  // salió de activos, pero aún faltan los datos completos del egreso por capturar.
  egresoPendiente?: boolean;
  egresadoAutoEn?: Date;
  notificacionAltaId?: string;

  // Reingreso confirmado al importar el reporte del SIS: el expediente tenía un
  // egreso de menos de 24 h (o el reporte traía el mismo ingreso ya egresado) y
  // ESDOMED confirmó que salió y volvió a ingresar. Ver lib/pacientes/egresoReciente.
  reingresoConfirmado?: {
    motivo: "mismo_ingreso" | "alta_reciente";
    egresoPrevioPacienteId?: string;
    egresoPrevioEstado: string;
    egresoPrevioFecha: Date;
    confirmadoPorId: string;
    confirmadoPorNombre: string;
    confirmadoEn: Date;
  };

  // COVID (legado del CSV)
  fechaPruebaCovid?: Date;
  estadoVacunaCovid?: string;

  // Certificado de defunción — Parte I (cadena causal)
  causaMuerteA?: DiagnosticoCIE;  // Causa directa / inmediata
  causaMuerteB?: DiagnosticoCIE;  // Causa intermedia
  causaMuerteC?: DiagnosticoCIE;  // Causa antecedente
  causaMuerteD?: DiagnosticoCIE;  // Causa básica (subyacente)

  // Certificado de defunción — Parte II (otros estados patológicos)
  estadoPatologicoI?: DiagnosticoCIE;
  estadoPatologicoII?: DiagnosticoCIE;

  // Cierre vital — enlace con módulo Fallecidos si aplica
  fallecidoId?: string;

  // Metadata
  creadoEn: Date;
  creadoPor: string;        // uid ESDOMED
  creadoPorNombre: string;
  actualizadoEn?: Date;
  actualizadoPor?: string;
}

// ============================================================================
// Atendidos en Emergencia — pacientes que pasaron por emergencia
// ============================================================================
// Módulo APARTE de pacientes/activos. Cada documento es una atención (visita) en
// emergencia, importada del reporte del SIS "Pacientes Atendidos En Emergencia".
// Se importa TODO el reporte (haya o no ingresado a hospitalización) para tener la
// trazabilidad de quien pasó por emergencia y además ingresó como activo. La ruta
// consulta por defecto a los que NO ingresaron.
//
// La identidad se comparte con el padrón por `expediente` (misma persona estable),
// pero este módulo SOLO LEE personas/pacientes para enriquecer/enlazar — nunca los
// escribe (el reporte trae muy pocos datos personales y ensuciaría el padrón).

// ¿Ingresó a hospitalización? — columna del reporte. "sin_dato" = celda vacía.
export type IngresoHospitalizacion = "si" | "no" | "sin_dato";
/** "ingreso" = pasó a hospitalización (no egresó de emergencia). */
export type CondicionAtencionEmergencia = "vivo" | "fallecido" | "otro" | "sin_dato" | "ingreso";

export interface AtencionEmergencia {
  id?: string;                  // == dedup determinista: `${expediente}__${YYYYMMDDHHmmss}`

  // ── Identidad (snapshot del reporte; referencia a personas por expediente) ──
  expediente: string;           // llave estable de persona (la misma del padrón)
  pacienteNombre: string;       // nombre completo tal como viene del reporte
  dui?: string;
  genero: Genero;
  edadTexto?: string;           // "30 años 11 meses 2 días" — texto crudo del reporte
  edadAnios?: number;           // años extraídos del texto (si se pudo)

  // ── Atención ──
  fechaHoraIngreso: Date;                  // llave temporal de la visita
  ingresoHospitalizacion: IngresoHospitalizacion; // ← filtro principal de la ruta
  tipoEgreso?: string;          // "Vivo" | "" | ...
  // Condición normalizada (ingreso + tipoEgreso) para contar/filtrar en el servidor;
  // la escribe la importación (condicionAtencion en lib/emergencia/helpers).
  // Docs anteriores: scripts/backfill-condicion-emergencia.mjs.
  condicionEgreso?: CondicionAtencionEmergencia;
  diagnostico?: string;         // texto libre (el reporte no trae CIE)
  categorizacion?: string;      // triage: "3 - Verde", "2 - Amarillo", ...
  llegaReferido: boolean;
  veteranoGuerra: boolean;
  medicoTriage?: string;
  especialidadTriage?: string;
  medicoAtiende?: string;
  especialidadAtiende?: string;
  fechaHoraEntradaTriage?: Date;  // "Fecha hora entrada triage"
  fechaHoraAltaIngreso?: Date;  // "Fecha hora alta o ingreso"
  // Tiempos del proceso de emergencia (texto crudo del reporte, ej. "00:03:03 hrs")
  tiempoLlegadaEstablecimiento?: string;
  tiempoDuracionTriage?: string;
  tiempoEsperaConsulta?: string;
  tiempoConsulta?: string;
  tiempoEvaluacion?: string;
  tiempoTotalEmergencia?: string; // "01:26:15"
  establecimientoProcedencia?: string;
  distanciaEntreEstablecimientos?: string;

  // ── Metadata de importación ──
  importadoEn: Date;
  importadoPorId: string;
  importadoPorNombre: string;
  archivoOrigen?: string;
}

// ============================================================================
// Hospital Día — pacientes crónicos que solo vienen a procedimientos
// ============================================================================
// Pacientes crónicos (hemodiálisis, quimioterapia, etc.) a los que SOLO se les
// crea el expediente: no ingresan a hospitalización ni ocupan cama. Se registran
// desde la Hoja de Identificación (reusa el parser/formulario de pacientes).
//
// Modelo: este registro (docId = expediente, uno por persona) es el marcador de
// "Hospital Día" + la lista del módulo. Al guardar también se crea/actualiza
// personas/{expediente} (el expediente canónico, vía guardarPersona). No escribe
// en `pacientes` (no hay ingreso). El snapshot de identidad permite listar sin joins.

export interface RegistroHospitalDia {
  id?: string;              // == expediente (id del documento)

  // ── Identidad (snapshot; la fuente de verdad es personas/{expediente}) ──
  expediente: string;
  apellidos: string;
  nombres: string;
  dui?: string;
  genero: Genero;
  fechaNacimiento?: Date;
  telefono?: string;

  // ── Trazabilidad ──
  creadoEn: Date;
  creadoPorId: string;
  creadoPorNombre: string;
  actualizadoEn?: Date;
  actualizadoPorId?: string;
  actualizadoPorNombre?: string;
}

// ============================================================================
// Gestiones de Trabajo Social (UTS) — registro transversal de intervenciones
// Reemplaza el Google Form "INTERVENCIONES PRESENCIALES". Un documento por
// intervención, ligado al paciente por expediente. De aquí salen como vistas las
// hojas diarias, la productividad (trabajadora × día) y la bitácora del paciente.
// El catálogo de `tipo` y `estadoPaciente` vive en src/lib/trabajosocial/catalogos.ts.
// ============================================================================

export interface GestionTS {
  id?: string;

  // Paciente — snapshot por expediente. El expediente puede NO existir en el
  // padrón (personas) cuando es un paciente ISBM / de rastreo / ya egresado;
  // por eso el nombre se guarda como texto y `vinculadoPadron` marca si calzó.
  expediente: string;
  pacienteNombre: string;
  servicio?: string;           // último servicio conocido del paciente
  estadoPaciente: import("@/lib/trabajosocial/catalogos").EstadoPacienteGestion;
  vinculadoPadron: boolean;    // true si el expediente existía en personas al registrar
  // Estancia (ingreso) sobre la que se hizo la gestión — id del doc de `pacientes`.
  // Un mismo expediente puede tener N estancias; sin esto la bitácora las mezcla.
  // Opcional: las gestiones anteriores a 2026-08 y las de pacientes fuera del
  // censo (ambulatorios / sin ingreso) no lo llevan.
  ingresoId?: string;

  // Intervención
  tipo: string;                // id del catálogo TIPOS_GESTION_TS
  resultadoVisita?: import("@/lib/trabajosocial/catalogos").ResultadoVisita; // solo para tipos del grupo "Visitas"
  modalidad: import("@/lib/trabajosocial/catalogos").ModalidadGestion; // presencial | llamada | videollamada
  duracionMin?: number;        // duración de la intervención en minutos (opcional)
  notas?: string;
  fecha: string;               // "YYYY-MM-DD" — día de la gestión (llave de las hojas diarias)

  // Autoría (la trabajadora que la realizó = quien la registra)
  trabajadoraId: string;
  trabajadoraNombre: string;   // p. ej. "Licda. Villatoro"

  // Metadata
  creadoEn: Date;
}

// ============================================================================
// Rastreo de pacientes (Trabajo Social) — paso 0 del flujo
// ============================================================================
// Un documento por expediente (docId = expediente). Se deriva de los pacientes
// activos creados por ESDOMED. Regla: sin `estado === "contactado"` el paciente
// NO puede pasar a seguimiento/visita.

// Un intento de contacto anotado en la bitácora del rastreo ("se llamó tal
// día y pasó esto"). Se agregan con arrayUnion — el historial nunca se pisa.
export interface IntentoContactoTS {
  fecha: string;               // "YYYY-MM-DD" del intento
  nota: string;                // qué pasó ("no contesta", "número equivocado"…)
  trabajadoraId: string;
  trabajadoraNombre: string;
  creadoEn: Date;              // Timestamp de cuándo se anotó
}

export interface RastreoTS {
  id?: string;                 // = expediente

  // Identidad — snapshot del paciente activo
  expediente: string;
  pacienteId?: string;         // id del ingreso en `pacientes`
  pacienteNombre: string;
  genero?: string;
  servicio?: string;
  cama?: string;
  vinculadoPadron: boolean;    // true si el expediente existe en el padrón

  // Datos de contacto que se rastrean (prellenados desde el paciente, editables)
  familiarNombre?: string;
  parentesco?: string;
  telefono?: string;
  direccionActual?: string;
  duiPaciente?: "menor" | "no_dui" | null; // motivo si el paciente no tiene DUI

  // Proceso
  estado: import("@/lib/trabajosocial/catalogos").EstadoRastreo;
  canalesIntentados?: import("@/lib/trabajosocial/catalogos").CanalRastreo[];
  intentos?: number;           // nº de intentos de contacto
  intentosContacto?: IntentoContactoTS[]; // bitácora por fecha de los intentos
  fechaContacto?: string;      // "YYYY-MM-DD" del contacto efectivo
  horaContacto?: string;
  duracionMin?: number;
  notas?: string;

  // Autoría (último que registró/actualizó el rastreo)
  trabajadoraId: string;
  trabajadoraNombre: string;
  creadoEn: Date;
  actualizadoEn?: Date;
}

// ============================================================================
// Busqueda de telefono — auditoria de consultas hechas por medicos
// ============================================================================

export interface BusquedaTelefono {
  id?: string;

  usuarioUid: string;
  usuarioNombre: string;
  usuarioEmail?: string;
  usuarioRole: "medico" | "admin";
  usuarioJvpm?: string;

  expedienteBuscado: string;
  expedienteNormalizado: string;

  encontrado: boolean;
  pacienteId?: string;
  pacienteExpediente?: string;
  pacienteNombre?: string;
  pacienteEstado?: EstadoPaciente;
  pacienteServicio?: string;
  pacienteCama?: string;

  creadoEn: Date;
}

// ============================================================================
// Consulta de Ficha de Paciente — auditoría del módulo "Buscar Paciente"
// Queda constancia de quién abrió la ficha rápida de un paciente (médicos,
// trabajo social y psicología), con qué criterio buscó y a quién consultó.
// ============================================================================

export type CriterioConsultaPaciente = "expediente" | "dui" | "nombre";

export interface ConsultaPaciente {
  id?: string;

  usuarioUid: string;
  usuarioNombre: string;
  usuarioEmail?: string;
  usuarioRole: UserRole;
  usuarioJvpm?: string;

  criterio: CriterioConsultaPaciente;
  termino: string;             // texto que se buscó (tal cual lo escribió el usuario)

  expedienteConsultado: string;
  pacienteNombre: string;
  tieneIngresoActivo: boolean;
  servicioActual?: string;
  camaActual?: string;
  totalEstancias: number;      // cuántos ingresos tiene registrados la persona

  creadoEn: Date;
}

// ============================================================================
// Visitas de familiares — gestión por Trabajo Social
// ============================================================================
// Modelo centrado en la TARJETA de visita: cada paciente internado tiene una
// tarjeta (un titular) que puede prestarse a otros familiares. La lista blanca
// es el roster de personas autorizadas/recordadas y SOLO acelera el registro
// (no bloquea). Las visitas del día se arman como una lista diaria por TS.

export interface VisitanteInfo {
  nombre: string;
  parentesco: string;
  dui?: string;
  telefono?: string;
}

export type EstadoTarjetaVisita = "activa" | "anulada";

export interface TarjetaVisita {
  id?: string;
  codigo: string;                 // identificador único de la tarjeta
  pacienteId: string;
  expediente: string;             // llave del paciente; también localiza la tarjeta
  pacienteNombre: string;
  servicio: string;
  cama?: string;

  titular: VisitanteInfo;         // responsable principal que recibe la tarjeta
  listaBlanca: VisitanteInfo[];   // autorizados/recordados (incluye al titular)

  estado: EstadoTarjetaVisita;
  anuladaPorAltaId?: string;      // id de la notificación de alta que la anuló (permite restaurarla si se revierte)
  creadoEn: Date;
  creadoPor: string;              // uid TS
  creadoPorNombre: string;
  actualizadoEn?: Date;
}

export type EstadoVisita = "programada" | "en_curso" | "finalizada" | "cancelada";

export interface Visita {
  id?: string;
  fecha: string;                  // YYYY-MM-DD (día de la visita)

  tarjetaId: string;
  pacienteId: string;
  expediente: string;
  pacienteNombre: string;
  servicio: string;
  cama?: string;

  // Quién visita — se llena en el check-in.
  visitante?: VisitanteInfo;
  esTitular?: boolean;

  estado: EstadoVisita;
  programada: boolean;            // true = vino de la lista diaria; false = espontánea
  entradaEn?: Date;
  salidaEn?: Date;

  comentarios?: string;           // notas de Trabajo Social sobre la visita
  cierreAutomatico?: boolean;     // salida marcada por el cierre automático de fin de día

  // Responsables de cada movimiento (pueden ser TS distintos entre turnos).
  entradaPorId?: string;          // uid TS que registró la entrada (check-in)
  entradaPorNombre?: string;
  salidaPorId?: string;           // uid TS que registró la salida (check-out); "Sistema" si fue cierre automático
  salidaPorNombre?: string;

  registradoPorId: string;        // uid TS que creó el registro (compat. registros previos)
  registradoPorNombre: string;
  creadoEn: Date;
}

// ============================================================================
// Recursos Humanos — Incapacidades y licencias del personal del hospital
// ============================================================================
// Sistema de gestión de licencias del personal acoplado a la Ley de Servicio
// Civil. NO confundir con SolicitudIncapacidad (constancias médicas que los
// médicos emiten a PACIENTES). Aquí el sujeto es el EMPLEADO del hospital.
// Solo el rol "rrhh" (y "admin") usa este módulo. Las reglas legales (topes por
// antigüedad, comportamiento al exceder) viven en src/lib/rrhh/.

export type GeneroEmpleado = "masculino" | "femenino";

// Padrón de empleados — espejo de la hoja CONSULTA (export del sistema de
// gobierno). Se importa, NO se teclea a mano. La llave es el código de plaza.
export interface Empleado {
  id?: string;              // == codigo (id del documento en /empleados)

  codigo: string;           // código de plaza, ej. "A-002" — llave estable
  nombre: string;           // "NOMBRES APELLIDOS"
  dui?: string;
  nit?: string;
  isss?: string;
  nup?: string;
  afp?: string;             // CONFIA | CRECER | ...
  genero?: GeneroEmpleado;

  cargo?: string;           // puesto funcional
  departamento?: string;    // unidad organizativa (deuniorg)
  fechaIngreso?: Date;      // feingreso — base para antigüedad

  // Datos presupuestarios / contractuales (snapshot del padrón)
  sueldoBasico?: number;
  partidaPresupuestaria?: string;
  unidadPresupuestaria?: string;
  lineaTrabajo?: string;
  codigoPresupuestario?: string;
  estadoPlaza?: string;     // "Ocupada" | ...

  email?: string;
  celular?: string;

  activo: boolean;          // false = plaza desocupada / empleado retirado

  // Metadata de importación
  importadoEn?: Date;
  actualizadoEn?: Date;
}

// Bolsas de saldo (la lógica de topes vive en src/lib/rrhh/saldos.ts).
// Cada bolsa se mide en su propia UNIDAD (días u horas):
//  - incapacidad:       DÍAS · enfermedad/accidente — tope 15×años, máx 90 (con goce)
//  - duelo_cuido:       DÍAS · duelo / cuido de pariente — tope 20
//  - personal_congoce:  HORAS · permiso personal con goce — tope 40 h (= 5 días de 8 h)
//  - permiso_singoce:   HORAS · permiso sin goce — tope 480 h (= 60 días de 8 h)
//  - maternidad:        DÍAS · 112 días por evento (no es bolsa anual)
//  - ninguna:           lactancia/decreto — no descuenta saldo (informativo)
export type BolsaLicencia =
  | "incapacidad"
  | "duelo_cuido"
  | "personal_congoce"
  | "permiso_singoce"
  | "maternidad"
  | "ninguna";

// Unidad en la que se mide y captura una licencia.
//  - "dias":  rango de fechas (días totales, inclusivo).
//  - "horas": un día con hora inicio→fin, en intervalos de 30 min.
export type UnidadLicencia = "dias" | "horas";

// Catálogo CERRADO de categorías (reemplaza el caos de texto libre del Excel).
export type CategoriaLicencia =
  | "enfermedad_comun"
  | "enfermedad_profesional"
  | "accidente_comun"
  | "accidente_trabajo"
  | "maternidad"
  | "duelo"
  | "cuido_pariente"
  | "personal"
  | "sin_goce"
  | "lactancia"
  | "decreto";

export type TipoDocumentoLicencia = "resolucion" | "acuerdo";

export interface Licencia {
  id?: string;

  // ── Empleado (referencia + snapshot al crear) ──
  empleadoCodigo: string;
  empleadoNombre: string;
  empleadoCargo?: string;
  empleadoDepartamento?: string;
  empleadoGenero?: GeneroEmpleado;

  // ── Clasificación ──
  categoria: CategoriaLicencia;
  bolsa: BolsaLicencia;            // derivada de la categoría (snapshot)
  unidad: UnidadLicencia;         // "dias" | "horas" — según la bolsa
  tipoDocumento: TipoDocumentoLicencia;
  esProrroga: boolean;
  conGoce: boolean;               // false = el documento completo es sin goce

  // ── Diagnóstico (solo médicas) ──
  diagnostico?: DiagnosticoCIE;

  // ── Periodo ──
  // Día-base: [fechaInicial, fechaFinal] como rango.
  // Hora-base: fechaInicial = fechaFinal = el día; horaInicio/horaFin "HH:MM".
  fechaInicial: Date;
  fechaFinal: Date;
  horaInicio?: string;            // "HH:MM" — solo licencias por horas
  horaFin?: string;               // "HH:MM" — solo licencias por horas
  cantidad: number;               // total en la unidad de la bolsa (días u horas)
  anio: number;                   // año calendario de fechaInicial (para saldos)

  // ── Desglose con/sin goce (cuando el exceso del tope se reclasifica) ──
  cantidadConGoce: number;
  cantidadSinGoce: number;

  // ── Control de tope ──
  excedeTope: boolean;            // true si superó el tope de su bolsa al emitirse
  justificacion?: string;         // obligatoria cuando excedeTope

  // ── Estado y trazabilidad ──
  creadoEn: Date;
  registradoPorId: string;        // uid RRHH
  registradoPorNombre: string;
  actualizadoEn?: Date;
  actualizadoPorId?: string;
  actualizadoPorNombre?: string;

  observaciones?: string;
}

// ─────────────────────────────────────────────────────────────────────────────
// PLANES DE TRABAJO ESDOMED (horarios mensuales)
//
// El asistente administrativo de ESDOMED arma un plan por mes: a cada empleado
// le asigna un código de horario (ver src/lib/esdomed/horarios.ts) por cada día
// del mes. El PDF resultante se presenta a RH con el formato oficial del Excel.
// Los empleados con rol esdomed consultan su propia fila en "Mi horario".
// ─────────────────────────────────────────────────────────────────────────────

// Permiso personal (trámite A1/A2 aprobado) reflejado en una fila del plan.
// Turno completo: la celda pasa a "PER" y aquí queda el turno que tenía.
// Fracción de turno: la celda CONSERVA su código y este registro anota las horas.
// Un registro (tramiteId, dia) ya aplicado nunca se re-aplica: si el asistente
// edita la celda después, su decisión manual prevalece.
export interface PermisoTramitePlan {
  dia: number;          // día del mes (1-based)
  tramiteId: string;    // doc de tramites_personal que lo originó
  horas: number;        // horas de permiso ese día
  parcial: boolean;     // true = fracción (la celda mantiene el turno)
  codigoTurno: string;  // turno asignado al momento de aplicar ("TH34")
}

// Una fila del plan = un empleado y sus asignaciones día por día.
export interface FilaPlanTrabajo {
  uid?: string;            // uid del usuario si está vinculado (para "Mi horario")
  codigoMarcacion: string; // "C-043" — llave que vincula con el usuario
  nombre: string;          // NOMBRE COMPLETO (snapshot)
  puesto: string;          // PUESTO (snapshot)
  tipoJornada?: "Administrativo" | "Operativo"; // clasificación exclusiva del plan
  grupo?: string;          // grupo del mes: Administrativo / Grupo 1-4 / Equipo de emergencia / Equipo de apoyo diurno / Consulta Externa
  orden?: number;          // orden manual dentro del grupo (menor primero); si falta, alfabético
  // Asignación por día del mes. Índice 0 = día 1. Valor: código de horario
  // ("MA2", "TH34"), marca especial ("VAC"|"INC"|"PER") o "" (descanso).
  asignaciones: string[];
  observaciones?: string;  // nota libre por persona (columna final del Excel)
  permisos?: PermisoTramitePlan[]; // permisos de trámites aprobados aplicados este mes
  vacaciones?: VacacionAplicadaPlan[]; // días VAC que pintó la programación anual
}

// Día que la programación anual de vacaciones marcó "VAC" en la fila, con lo
// que había antes para poder devolverlo si la vacación se mueve. Si el
// asistente cambia la celda a mano, el registro se queda y no se vuelve a pintar.
export interface VacacionAplicadaPlan {
  dia: number;          // 1..31
  codigoTurno: string;  // lo que tenía la celda antes de VAC ("" = descanso)
}

// Programación anual de vacaciones del personal operativo de ESDOMED.
// Colección `vacaciones_programadas`, doc id = año ("2027"). La arma el admin;
// el editor del plan la aplica como marcas VAC (lib/esdomed/vacaciones).
export interface VacacionProgramada {
  uid: string;
  codigoMarcacion: string;
  nombre: string;       // snapshot
  mes: number;          // 1-12
  quincena: 1 | 2;      // 1 = del 1 al 15, 2 = del 16 al 30
}

export interface ProgramacionVacaciones {
  anio: number;
  asignaciones: VacacionProgramada[];
  actualizadoEn?: Date;
  actualizadoPorId?: string;
  actualizadoPorNombre?: string;
}

export interface PlanTrabajo {
  id?: string;             // == periodo, ej. "2026-06"
  // Área del hospital a la que pertenece el plan. Los planes de ESDOMED (colección
  // `planes_trabajo`, doc id == periodo) no llevan área; los planes de las demás
  // áreas viven en `planes_trabajo_areas` con doc id `{areaId}_{periodo}` y estos
  // dos campos siempre presentes. Catálogo de áreas: src/lib/areas-trabajo.ts.
  areaId?: string;         // ej. "terapia-respiratoria"
  areaNombre?: string;     // snapshot del nombre, ej. "Unidad de Terapia Respiratoria"
  periodo: string;         // "YYYY-MM"
  anio: number;
  mes: number;             // 1-12
  numeroHoras?: string;    // texto libre del encabezado, ej. "168 Administrativo / 168 operativo"
  metaHorasAdmin?: number; // Metas numéricas para validación
  metaHorasOperativas?: number;
  filas: FilaPlanTrabajo[];
  // Personas del roster quitadas a mano de ESTE mes ("Quitar de este mes"): la
  // sincronización con el roster no las vuelve a agregar. No pasa a meses nuevos.
  quitados?: QuitadoPlanTrabajo[];

  // Trazabilidad
  creadoEn: Date;
  creadoPorId: string;
  creadoPorNombre: string;
  actualizadoEn?: Date;
  actualizadoPorId?: string;
  actualizadoPorNombre?: string;
}

export interface QuitadoPlanTrabajo {
  uid: string;
  nombre: string;
}

// ============================================================================
// Trámites de Personal (ESDOMED)
// ============================================================================

export type CategoriaTramitePersonal = 
  | "A1_permiso_con_goce"
  | "A2_permiso_sin_goce"
  | "A3_enfermedad"
  | "A4_compensatorio"
  | "A5_consulta_isss"
  | "A6_paternidad"
  | "A7_enfermedad_pariente"
  | "A8_duelo"
  | "A9_otros"
  | "B_cambio_turno_individual"
  | "C_cambio_turno_2personas"
  | "D_licencia_o_acciones"
  | "E_inconsistencias_marcacion"
  | "F_tiempo_extra"
  | "G_misiones_oficiales";

export type EstadoTramitePersonal = "subido" | "pendiente" | "aprobado" | "rechazado" | "anulado";

// Ajuste de las horas de un permiso ya presentado (solicitud verbal del
// colaborador el mismo día). Solo el admin lo registra; la justificación es
// obligatoria y la lista queda como historial del trámite.
export interface AjusteHorasTramite {
  horasAnteriores: number;
  horasNuevas: number;
  /** Qué extremo se movió: "fin" conserva el inicio (lo habitual); "inicio" conserva el fin. */
  extremo?: "inicio" | "fin";
  justificacion: string;
  porId: string;
  porNombre: string;
  en: Date;
}

// Excepción a la regla de un permiso personal por grupo operativo y día: el
// admin aprueba aunque el grupo ya tenga otro permiso aprobado esa fecha, con
// justificación obligatoria. Guarda contra qué permisos chocaba.
export interface ExcepcionCupoPermiso {
  justificacion: string;
  choques: { fecha: string; grupo: string; empleadoNombre: string }[];
  porId: string;
  porNombre: string;
  en: Date;
}

// Un trámite rechazado por error que vuelve a revisión (lo hace quien puede
// resolverlo). Guarda el rechazo que deshace, porque el trámite lo pierde.
export interface ReaperturaTramite {
  motivo: string;
  porId: string;
  porNombre: string;
  en: Date;
  rechazo: { porNombre?: string; en?: Date; comentario?: string };
}

export interface TramitePersonal {
  id?: string;
  categoria: CategoriaTramitePersonal;
  empleadoId: string;
  empleadoNombre: string;
  // Solo si otra persona lo presentó a nombre del empleado (gestionaTramitesDe).
  presentadoPor?: { uid: string; nombre: string; en: unknown };

  // Documentos
  documentoUrl?: string;    // legado: un solo adjunto
  documentoNombre?: string; // legado
  documentos?: { url: string; nombre: string }[]; // hasta 5 adjuntos
  notas?: string;

  // Solicitudes (A1, A2)
  fechaInicio?: Date;
  fechaFin?: Date;
  horas?: number;
  // "ordinario" si se solicita en o antes de la fecha del permiso;
  // "diferido" si se solicita después (permiso retroactivo).
  tipoSolicitud?: "ordinario" | "diferido";

  // E. Inconsistencias de marcación presentada desde "Mis marcaciones"
  reclamoMarcacion?: ReclamoMarcacion;

  estado: EstadoTramitePersonal;

  creadoEn: Date;
  actualizadoEn?: Date;

  // Aprobación
  revisadoPorId?: string;
  revisadoPorNombre?: string;
  revisadoEn?: Date;
  comentariosRevision?: string;

  // Ajustes de horas hechos por el admin (más antiguo primero)
  ajustesHoras?: AjusteHorasTramite[];

  // Aprobado como excepción a la regla de un permiso por grupo y día
  excepcionCupo?: ExcepcionCupoPermiso;

  // Rechazos deshechos (más antiguo primero)
  reaperturas?: ReaperturaTramite[];

  // Anulación: el empleado no tomó un permiso ya aprobado. Solo el admin, y solo sin adjuntos.
  anuladoPorId?: string;
  anuladoPorNombre?: string;
  anuladoEn?: Date;
  motivoAnulacion?: string;
}

// Archivero permanente del expediente de cada empleado ESDOMED: evaluaciones
// (ej. Norma Técnica de Hechos Vitales) y amonestaciones por algún
// procedimiento. Solo el admin registra/elimina; cada empleado consulta
// únicamente las suyas (ver firestore.rules, colección evaluaciones_personal).
// "semestral" = pestaña E. Semestral: las evaluaciones semestrales (ver categoriaDeEntrada).
export type CategoriaArchivoPersonal = "evaluacion" | "amonestacion" | "diploma" | "semestral";

export interface EvaluacionPersonal {
  id?: string;
  empleadoId: string;
  empleadoNombre: string;
  // Pestaña de la ficha donde se muestra (evaluacion | amonestacion | diploma | semestral). Las entradas anteriores no lo traen:
  // se deduce con categoriaDeEntrada() en src/lib/evaluacionesPersonal.ts.
  categoria?: CategoriaArchivoPersonal;
  tipo: string; // catálogo abierto, ver CATEGORIAS_ARCHIVO_PERSONAL en src/lib/evaluacionesPersonal.ts
  notas?: string;
  nota?: number; // calificación 0–10, solo evaluaciones (mínimo para aprobar: NOTA_MINIMA_EVALUACION = 7)
  origen?: string; // quién lo generó (p. ej. "evaluacion_desempeno" = copia de la evaluación semestral)
  notaPorRevisar?: boolean; // se reemplazó el archivo después de poner la nota: el admin debe confirmarla o corregirla
  archivos?: AdjuntoBitacora[];
  fecha: Date; // fecha de la evaluación/amonestación (no necesariamente hoy)
  registradaPorId: string;
  registradaPorNombre: string;
  creadoEn: Date;
}

// ─────────────────────────────────────────────────────────────────────────────
// Inconsistencias de marcación (estadísticas, solo admin)
//
// Espejo del "Reporte Descuentos {Mes} de {Año}" que RRHH genera del reloj
// marcador (JasperReports). Cada mes el admin sube el PDF; se lee en el
// navegador (src/lib/inconsistenciasMarcacion) y se guarda UN documento por mes
// en `inconsistencias_marcacion/{YYYY-MM}`. Solo trae a quien tuvo descuentos y
// solo los días con incidencia. El salario del encabezado NO se guarda.
// ─────────────────────────────────────────────────────────────────────────────

export interface DiaInconsistenciaMarcacion {
  fecha: string;          // "2026-09-02" — día en que INICIA el turno
  horario: string;        // "07:00 - 15:00" (turno de 24 h: "07:00 - 07:00")
  entrada: string;        // "HH:MM"; "00:00" = no hay marca
  salida: string;
  salidaComida: string;
  entradaComida: string;
  entradaPausa: string;
  salidaPausa: string;
  trabajadas: string;     // "HH:MM"
  septimo: number;        // $
  ausencia: number;       // $ descontado como ausencia (turno completo)
  minutos: number;        // TIEMPO descontado
  monto: number;          // $ descontado ese día
}

export interface ConceptoDescuentoMarcacion {
  minutos: number;
  monto: number;
}

export interface EmpleadoInconsistenciasMarcacion {
  codigoMarcacion: string; // "C-043" — mismo código que UserProfile.codigoMarcacion
  nombre: string;
  plaza: string;           // "Técnico en Estadística y Documentos Médicos"
  dias: DiaInconsistenciaMarcacion[];
  // Resumen del reporte, tal cual (montos oficiales)
  total: number;
  tardanza: ConceptoDescuentoMarcacion;          // TARDANZA - SALIDA TEMP.
  ausencias: ConceptoDescuentoMarcacion;
  permisoSinGoce: ConceptoDescuentoMarcacion;
  incapacidadSinGoce: ConceptoDescuentoMarcacion;
  septimo: { cantidad: number; monto: number };
  minutosPeriodoAnterior: number;
}

export interface ReporteInconsistenciasMarcacion {
  id?: string;             // == periodo
  periodo: string;         // "2026-09"
  anio: number;
  mes: number;             // 1-12
  unidad: string;          // "ESDOMED"
  fechaImpresion: string | null; // "01-oct-2026 5.42 PM" (texto del reporte)
  totalGeneral: number;
  empleados: EmpleadoInconsistenciasMarcacion[];
  archivoNombre: string;
  cargadoEn: Date;
  cargadoPorId: string;
  cargadoPorNombre: string;
  // Lo pone el admin al revisar el mes y publicarlo al personal; sin él, nadie
  // más que el admin ve el mes. Volver a subir el PDF lo retira.
  publicacion?: PublicacionInconsistenciasMarcacion;
}

export interface PublicacionInconsistenciasMarcacion {
  publicadoEn: Date;
  publicadoPorId: string;
  publicadoPorNombre: string;
  personas: number;        // copias creadas (personas vinculadas a un usuario)
  sinVincular: string[];   // códigos del reporte sin usuario: esas personas no lo ven
}

// Copia por persona de un mes PUBLICADO: `inconsistencias_marcacion_personal/
// {YYYY-MM}_{CODIGO}`. Existe porque las reglas de Firestore no pueden filtrar
// dentro del arreglo `empleados` del documento mensual; cada empleado lee solo
// las suyas por `empleadoId` (uid resuelto por código de marcación al publicar).
export interface InconsistenciasMarcacionPersonal extends EmpleadoInconsistenciasMarcacion {
  id?: string;
  periodo: string;
  anio: number;
  mes: number;
  unidad: string;
  fechaImpresion: string | null;
  empleadoId: string;
  publicadoEn: Date;
}

// Días que el empleado reclama en un trámite "E. Inconsistencias de marcación",
// copiados del reporte al presentarlo (quien revisa no lee las copias personales).
export interface DiaReclamadoMarcacion {
  fecha: string;           // "2026-09-02"
  horario: string;         // "07:00 - 15:00"
  incidencia: string;      // "Olvidó marcar salida"
  monto: number;
  plan: string | null;     // lo que decía el plan ese día ("Vacaciones", "MA2 · 7:00 am – 3:00 pm")
  motivo: string | null;   // por qué podría proceder ("El plan marca vacaciones ese día")
}

export interface ReclamoMarcacion {
  periodo: string;         // "2026-09"
  dias: DiaReclamadoMarcacion[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Transporte institucional
// ─────────────────────────────────────────────────────────────────────────────

// Vehículo o equipo de la flota. Colección: vehiculos_transporte
export interface VehiculoTransporte {
  id?: string;
  placa: string;               // "N-17895" (los equipos sin placa usan un alias, ej. "PODADORA")
  nombre: string;              // "TOYOTA HILUX 2BLE CABINA"
  tipo: import("@/lib/transporte/catalogos").TipoVehiculo;
  combustible: "diesel" | "gasolina";
  kmActual?: number;           // último odómetro conocido (lo actualiza cada viaje finalizado)
  estado: "activo" | "taller" | "baja";
  notas?: string;
  creadoEn: Date;
  actualizadoEn?: Date;
}

// Un viaje/misión: la solicitud pública y todo su ciclo de vida en UN doc.
// Colección: viajes_transporte — docId = folio (código no adivinable: conocerlo
// equivale a poder consultar esa solicitud sin cuenta).
export interface ViajeTransporte {
  id?: string;
  folio: string;
  estado: import("@/lib/transporte/catalogos").EstadoViaje;

  // Solicitud (formulario público — identidad autodeclarada, la valida el jefe)
  solicitanteUid: string;      // uid (normalmente anónimo) que creó la solicitud
  solicitanteNombre: string;
  solicitanteDui: string;
  solicitanteCodigoEmpleado: string;
  telefono?: string;           // teléfono o extensión de contacto
  area: string;                // código+nombre del centro de costos ("659-Lavandería")
  mision: string;
  personal?: string;           // nombres del personal que participa en la misión
  destinoTexto: string;
  destinoLat?: number;         // pin opcional del mapa
  destinoLng?: number;
  fechaNecesita: string;       // "YYYY-MM-DD"
  horaNecesita: string;        // "HH:MM"

  // Gestión (jefe de transporte)
  vehiculoId?: string;
  vehiculoNombre?: string;     // snapshot "placa · nombre"
  motoristaId?: string;
  motoristaNombre?: string;
  autorizadoPorId?: string;
  autorizadoPorNombre?: string;
  motivoRechazo?: string;      // obligatorio al rechazar
  esTraslado?: boolean;        // clasificación PERC (664_1) — la marca el jefe

  // Ejecución (motorista)
  horaSalida?: string;         // "HH:MM"
  kmSalida?: number;
  horaEntrada?: string;
  kmEntrada?: number;
  kmRecorrido?: number;        // kmEntrada - kmSalida (calculado al finalizar)

  // Origen del registro: "publico" = formulario de folio; "interno" = lo levantó
  // el jefe desde el tablero (viaje por orden verbal, emergencia, mandado).
  origen?: "publico" | "interno";
  registradoPorNombre?: string; // solo en los internos

  // Bitácora de auditoría del viaje: quién hizo qué y cuándo. Se agrega con
  // arrayUnion en cada acción; nunca se reescribe.
  historial?: EventoViajeTransporte[];

  creadoEn: Date;
  actualizadoEn?: Date;
}

// Una línea de la bitácora de auditoría de un viaje.
export interface EventoViajeTransporte {
  en: Date;
  accion:
    | "creado"
    | "asignado"
    | "rechazado"
    | "cancelado"
    | "en_ruta"
    | "finalizado"
    | "cerrado_por_jefe"
    | "corregido";
  porId: string;
  porNombre: string;
  detalle?: string;            // texto libre: motivo, valores corregidos, aviso de conflicto…
}

// Checklist diario del vehículo (requisito para iniciar ruta).
// Colección: checklists_vehiculo — docId = `${vehiculoId}_${fecha}_${motoristaId}`
export interface ChecklistVehiculo {
  id?: string;
  vehiculoId: string;
  vehiculoNombre: string;
  fecha: string;               // "YYYY-MM-DD"
  motoristaId: string;
  motoristaNombre: string;
  items: Record<string, boolean>; // id del ítem del catálogo → Sí/No
  nivelCombustible: import("@/lib/transporte/catalogos").NivelCombustible;
  kilometraje?: number;
  observaciones?: string;
  creadoEn: Date;

  // Novedades: derivados de `items` al guardar para que el jefe pueda consultar
  // las fallas sin leer todos los checklists (consulta por igualdad, sin índice).
  tieneFallas?: boolean;
  itemsEnNo?: string[];        // ids del catálogo que quedaron en NO
  atendido?: boolean;          // el jefe ya revisó la novedad
  atendidoPorId?: string;
  atendidoPorNombre?: string;
  atendidoEn?: Date;
  notaAtencion?: string;       // qué se hizo con la falla
}

// ============================================================================
// Censos de Emergencia (demanda espontánea y referidos)
// ============================================================================
// Digitación en vivo por los médicos de emergencia; reemplaza los libros de
// Excel "DEMANDAS ESPONTANEAS" y "REFERIDOS A HES" (una hoja por mes). Los
// catálogos normalizados viven en src/lib/emergencia/censos.ts. Solo se
// prellena la identidad del paciente (padrón personas + control de ingresos);
// todo lo clínico es criterio del médico que digita.

// Rangos de turno fijos del censo (columna HORARIO del Excel).
export type TurnoEmergencia = "t00_07" | "t07_15" | "t15_19" | "t19_24";

export type TriageEmergencia = "rojo" | "amarillo" | "verde";

// Destino del paciente en demanda espontánea (columna DESTINO DE PACIENTE).
// "alta_voluntaria" cubre también el alta exigida (misma figura en el censo).
export type DestinoEmergencia =
  | "alta"
  | "alta_voluntaria"
  | "ingreso"
  | "referencia"
  | "fuga";

// Estado de digitación de un registro de censo. Es DERIVADO al guardar:
// "abierto" mientras falte algún campo obligatorio (el médico registra al
// paciente al entrar y completa durante/al final del turno), "cerrado"
// automáticamente cuando todo está digitado.
export type EstadoRegistroCenso = "abierto" | "cerrado";

// Quién hizo la atención: DERIVADO al guardar según a qué lista del catálogo vivo
// pertenece lo anotado en staffEvalua (tipoEvaluador). Separa las atenciones del
// staff de las de médicos generales; "especialidad" es cuando se anota la
// especialidad y no una persona. null = fuera de las listas (registros antiguos
// de texto libre).
export type TipoEvaluadorEmergencia = "staff" | "medico_general" | "especialidad";

export type TipoCenso = "demanda" | "referidos";

// dimensión → clave → cantidad de registros.
export type ConteosCenso = Record<string, Record<string, number>>;

// Contadores de un mes de censo: lo que lee el tablero (colección censo_resumen,
// id "{tipo}-YYYY-MM"). No lleva datos de pacientes. Ver lib/emergencia/resumenCenso.ts.
export interface ResumenCensoMes {
  tipo: TipoCenso;
  mes: string;                    // YYYY-MM en hora de El Salvador
  total: number;
  conteos: ConteosCenso;
}

// Lo que los médicos agregan al catálogo de personal de los censos de emergencia
// (colección censo_catalogo_personal, id = claveCatalogo(nombre)).
export interface EntradaCatalogoPersonal {
  tipo: TipoEvaluadorEmergencia;
  nombre: string;
  creadoEn: Date;
  creadoPorId: string;
  creadoPorNombre: string;
}

// Expediente que ESDOMED crea antes de que el paciente llegue (Código Infarto, Chat
// Marcapasos). Va aparte de control_ingresos para no salir en la cola de los
// médicos; al llegar se registra el ingreso normal. Ver lib/esdomed/expedientesProgramados.
export interface ExpedienteProgramado {
  id?: string;
  expediente: string;
  dui?: string;
  apellidos: string;
  nombres: string;
  edad?: number;
  genero?: "masculino" | "femenino";
  solicitud: string;              // SOLICITUDES_PROGRAMADAS
  fechaPresentacion: string;      // YYYY-MM-DD, día en que se espera al paciente
  estado: "pendiente" | "presentado";
  responsableIngresoNombre: string;
  creadoPor: string;
  creadoPorNombre: string;
  creadoEn: Date;
  // Al llegar el paciente:
  presentadoEn?: Date;
  presentadoPorId?: string;
  presentadoPorNombre?: string;
  controlIngresoId?: string;      // ingreso que se registró al llegar
}

export interface CensoDemandaEspontanea {
  id?: string;

  // ── Digitación ──
  estadoRegistro: EstadoRegistroCenso;
  camposFaltantes?: string[];     // qué falta para cerrar (snapshot al guardar)

  // ── Atención ──
  fecha: Date;                    // estampa de la atención (auto al crear)
  turno: TurnoEmergencia;         // lo elige el médico (chips)

  // ── Identidad (prellenada de personas / control de ingresos; editable) ──
  expediente: string;
  pacienteNombre: string;
  edad?: number;
  genero: Genero | null;          // null mientras el registro está abierto

  // Vínculo con el registro EXACTO de control_ingresos desde cuyo botón "+"
  // se creó (un paciente puede tener varias consultas en la cola; el censo se
  // diferencia por atención, no solo por expediente). null si se digitó sin
  // pasar por la cola.
  controlIngresoId?: string | null;

  // ── Evaluación (criterio del médico) ──
  triage: TriageEmergencia | null;
  condicion: "vivo" | "fallecido";
  diagnosticos: DiagnosticoCIE[]; // impresión diagnóstica, restringida a CIE-10
  especialidad: string;           // catálogo vivo de especialidades, o "Otra"

  // ── Referencia de entrada ──
  traeReferencia: boolean;
  lugarReferencia?: string;       // solo si traeReferencia

  // ── Destino ──
  destino: DestinoEmergencia | null;
  servicioIngresar?: string;      // solo si destino == "ingreso"
  centroRefiere?: string;         // solo si destino == "referencia"

  // ── Médicos ──
  staffEvalua: string;            // quien evalúa: staff, médico general o una especialidad
  evaluadoPor: TipoEvaluadorEmergencia | null; // derivado de staffEvalua
  reevaluacion?: string;          // vacío/undefined = no aplica
  medicosGenerales?: string[] | string; // los del turno, del catálogo (string = registros viejos en texto libre; normalizar con medicosGeneralesLista)
  ventilacionMecanica: boolean;

  // ── Administrativo ──
  consulta48h: boolean;           // derivado: mismo expediente en las últimas 48 h
  aseguradoIsss: boolean;
  empleadoHes: boolean;
  dependencia?: string;           // solo si empleadoHes

  // ── Procedimientos (catálogo, chips) ──
  // Un solo campo desde 2026-09-01: Unidad de Emergencia (vacío = "NO").
  procedimientosUE: string[];
  procedimientosMaxima?: string[]; // RETIRADO — solo en registros viejos; se funde en procedimientosUE al editar

  // PLAN Y OBSERVACIONES — notas médicas agregables, cada una con estampa
  // de fecha/hora al momento de agregarla. Único texto libre del censo.
  notas?: { texto: string; fecha: Date }[];

  // ── Trazabilidad ──
  creadoEn: Date;
  creadoPorId: string;
  creadoPorNombre: string;
  actualizadoEn?: Date;
}

// Clasificación derivada de la columna "REFERENCIA EN SIS (no modificar)":
// se calcula de hospitalReferencia + referenciaSis, nunca se digita.
export type ClasificacionSisReferido =
  | "HNSR CON REF SIS"
  | "HNSR SIN REF SIS"
  | "OTROS HOSP CON REF SIS"
  | "OTROS HOSP SIN REF SIS"
  | "DR SV";

export interface CensoReferido {
  id?: string;

  // ── Digitación ──
  estadoRegistro: EstadoRegistroCenso;
  camposFaltantes?: string[];     // qué falta para cerrar (snapshot al guardar)

  // ── Atención ──
  fecha: Date;
  turno: TurnoEmergencia;

  // ── Identidad (prellenada de personas / control de ingresos; editable) ──
  expediente: string;
  pacienteNombre: string;
  edad?: number;
  genero: Genero | null;          // null mientras el registro está abierto

  // Vínculo con el registro exacto de control_ingresos (ver
  // CensoDemandaEspontanea.controlIngresoId).
  controlIngresoId?: string | null;

  // ── Referencia ──
  hospitalReferencia: string;     // lib/emergencia/establecimientosCenso (frecuente o nombre SIMMOW)
  referenciaSis: boolean;         // ¿trae referencia registrada en SIS?
  clasificacionSis: ClasificacionSisReferido | null; // derivada (null sin hospital)

  // ── Evaluación ──
  condicion: "estable" | "inestable" | null;
  dispositivoO2: string;          // catálogo DISPOSITIVOS_O2
  diagnosticos: DiagnosticoCIE[];
  discrepanciaDiagnostico: "si" | "no" | "no_aplica";
  modificacionServicio: "si" | "no" | "no_aplica";
  servicioIngreso: string;        // SERVICIOS_HOSPITALARIOS o DESENLACES_SIN_INGRESO

  // ── Médicos ──
  staffEvalua: string;            // quien evalúa: staff, médico general o una especialidad
  evaluadoPor: TipoEvaluadorEmergencia | null; // derivado de staffEvalua
  reevaluacion?: string;          // vacío/undefined = no aplica
  medicosGenerales?: string[] | string; // ver CensoDemandaEspontanea.medicosGenerales

  // ── Tiempos ──
  tiempoPermanencia: string;      // catálogo TIEMPOS_PERMANENCIA
  razonDemora?: string;           // catálogo RAZONES_DEMORA — solo si > 1 hora

  // ── Procedimientos ──
  // Un solo campo desde 2026-09-01: Unidad de Emergencia (vacío = "NO").
  procedimientosUE: string[];
  procedimientosMaxima?: string[]; // RETIRADOS — solo en registros viejos; se funden en procedimientosUE al editar
  otrosProcedimientos?: string[];

  // OBSERVACIONES — notas médicas agregables con estampa de fecha/hora.
  notas?: { texto: string; fecha: Date }[];

  // ── Trazabilidad ──
  creadoEn: Date;
  creadoPorId: string;
  creadoPorNombre: string;
  actualizadoEn?: Date;
}
