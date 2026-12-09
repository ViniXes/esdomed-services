/**
 * Reglas del MINSAL para codificar procedimientos con CIE-9-MC, a la mano para cualquier
 * módulo de services (ayudas en pantalla, validaciones, capacitación).
 *
 * Fuentes (ambas del MINSAL, El Salvador):
 *  - Presentación «Fortalecimiento del registro de procedimientos quirúrgicos, diagnósticos y no
 *    quirúrgicos CIE-9-MC y calidad de información estadística hospitalaria», Unidad de
 *    Estadística e Información (Lic. Ana Maritza Elizabeth Meléndez Guevara). Las reglas están
 *    numeradas como en la presentación.
 *  - Lista tabular de procedimientos, Vol. 3 CIE-9-MC, versión 2024 (convenciones del inicio).
 *
 * Es un resumen fiel a esos documentos, no un criterio propio: si el MINSAL los actualiza, se
 * corrige aquí. El catálogo de códigos está en `cie9.ts`.
 */

export interface ReglaCIE9 {
  /** Número de regla en la presentación del MINSAL; sin número = apartado sin numerar. */
  numero?: number;
  id: string;
  titulo: string;
  /** Puntos de la regla, tal cual los plantea la presentación. */
  puntos: string[];
}

/** Objetivo declarado por el MINSAL para la codificación en ESTADÍSTICA. */
export const OBJETIVO_CODIFICACION_CIE9 =
  "Orientar al personal ESDOMED en la aplicación de reglas técnicas para identificar, seleccionar, " +
  "validar y registrar códigos de procedimientos quirúrgicos, diagnósticos y no quirúrgicos CIE-9-MC, " +
  "para una codificación correcta, completa, consistente, verificable y sustentada en la " +
  "documentación clínica.";

/** Los tres tipos de procedimiento que se registran. */
export const TIPOS_PROCEDIMIENTO_CIE9 = [
  { tipo: "Quirúrgicos", descripcion: "Intervenciones en quirófano para tratamiento de patologías o reparación tisular." },
  {
    tipo: "Diagnósticos",
    descripcion: "Estudios invasivos y no invasivos para la confirmación de patologías (endoscopias, biopsias, cateterismos).",
  },
  {
    tipo: "Terapéuticos",
    descripcion: "Tratamientos no quirúrgicos complejos como hemodiálisis, quimioterapia, radioterapia y rehabilitación.",
  },
] as const;

/** Reglas técnicas de codificación (diapositivas «Regla 1» a «Regla 8» y apartados siguientes). */
export const REGLAS_CODIFICACION_CIE9: ReglaCIE9[] = [
  {
    numero: 1,
    id: "solo-realizados",
    titulo: "Codificar únicamente procedimientos realizados",
    puntos: [
      "La fuente principal para procedimientos quirúrgicos es el informe o reporte postoperatorio.",
      "El código debe representar la intervención efectivamente realizada, no la planificada (ej.: programada colecistectomía laparoscópica, realizada abierta: se codifica la abierta).",
      "No se debe asignar un código basándose únicamente en: el diagnóstico, la solicitud quirúrgica, la programación de cirugía, el consentimiento informado, la evolución médica ni la descripción verbal del procedimiento.",
      "Si hay discrepancia, revisar el expediente clínico y solicitar aclaración al profesional responsable (cirujano titular) cuando sea necesario.",
      "Ejemplo: diagnóstico principal N81.3 (prolapso uterovaginal completo), programada histerectomía vaginal 68.5, realizada colpectomía 70.41: se codifica 70.41.",
    ],
  },
  {
    numero: 2,
    id: "identificar-accion",
    titulo: "Identificar el procedimiento (la acción quirúrgica)",
    puntos: [
      "Antes de registrar el código, determinar qué se hizo: resección, escisión, extirpación, reparación, drenaje, biopsia, reconstrucción, sustitución, derivación, fijación, extracción, liberación, amputación, anastomosis, exploración, inserción o revisión.",
    ],
  },
  {
    numero: 3,
    id: "identificar-sitio",
    titulo: "Identificar el sitio anatómico",
    puntos: [
      "Determinar qué estructura fue intervenida: órgano, segmento, tejido, articulación, vaso, nervio, lado o región anatómica.",
      "No basta registrar «cirugía de rodilla»: debe determinarse si fue artroplastia, artroscopia, reparación ligamentaria, meniscectomía, reconstrucción u otro procedimiento.",
    ],
  },
  {
    numero: 4,
    id: "determinar-tecnica",
    titulo: "Determinar la técnica",
    puntos: [
      "La técnica puede modificar el código: abierto, laparoscópico, endoscópico, artroscópico, percutáneo, transuretral, vaginal, toracoscópico u otro abordaje específico.",
    ],
  },
  {
    numero: 5,
    id: "lista-tabular",
    titulo: "Verificar la lista tabular del procedimiento realizado",
    puntos: [
      "Antes de registrar un código, validar: descripción, subcategorías, notas, inclusiones, exclusiones, instrucciones, especificaciones técnicas y requisitos de codificación adicional.",
      "Flujo: lista tabular → validación → registro.",
    ],
  },
  {
    numero: 6,
    id: "mas-especifico",
    titulo: "Seleccionar el código más específico",
    puntos: [
      "Usar el código que represente con mayor precisión el procedimiento documentado.",
      "No utilizar un código inespecífico cuando exista uno que lo describa adecuadamente.",
      "Considerar: órgano, técnica, abordaje, procedimiento, dispositivo y lateralidad u otra característica exigida por la clasificación.",
    ],
  },
  {
    numero: 7,
    id: "procedimiento-principal",
    titulo: "Procedimiento principal",
    puntos: [
      "Analizar: objetivo de la cirugía, diagnóstico principal, procedimiento realizado, órgano tratado y relación con los demás procedimientos.",
      "Es el procedimiento realizado con fines terapéuticos (más que diagnósticos), directamente relacionado con el diagnóstico principal que motivó el ingreso o la atención.",
      "Con varios procedimientos en el mismo acto quirúrgico, el principal se selecciona habitualmente por su mayor complejidad, por constituir el tratamiento definitivo de la afección principal o por haber requerido el mayor esfuerzo técnico.",
      "Debe estar debidamente documentado en el expediente clínico.",
      "No seleccionarlo solo por: la duración de la intervención, el número de profesionales, el uso de anestesia ni el orden en que aparecen escritos en el reporte postoperatorio. Aplicar la clasificación y las reglas institucionales.",
    ],
  },
  {
    numero: 8,
    id: "procedimientos-adicionales",
    titulo: "Procedimientos adicionales o secundarios",
    puntos: [
      "Codificar otros procedimientos cuando sean: independientes, clínicamente significativos, realizados realmente y no incluidos de manera integral en el procedimiento principal.",
      "Son los realizados durante el mismo episodio de atención o acto quirúrgico, además del principal; incluyen intervenciones diagnósticas o terapéuticas auxiliares.",
      "Ejemplos: biopsias simultáneas, drenajes, procedimientos auxiliares sobre el sistema vascular, colocación de dispositivos secundarios.",
      "Apoyan el manejo clínico o resuelven hallazgos asociados, pero no fueron la causa principal de la intervención.",
    ],
  },
  {
    id: "repetidos-duplicados",
    titulo: "Procedimientos repetidos o duplicados",
    puntos: [
      "Si durante el mismo episodio se observa el mismo procedimiento varias veces, analizar: si es el mismo sitio, si son sitios diferentes, si la clasificación permite repetición y si existe un código que englobe la intervención.",
      "No se deben duplicar códigos simplemente porque el procedimiento tenga varios pasos.",
    ],
  },
  {
    id: "endoscopia",
    titulo: "Procedimientos diagnósticos e intervencionismo — endoscopia",
    puntos: [
      "Determinar si la endoscopia fue exclusivamente diagnóstica, terapéutica o utilizada como vía de acceso para una cirugía.",
      "Si es únicamente exploratoria (digestiva, bronquial, respiratoria), se asigna el código de inspección (ej.: broncoscopia 33.22).",
      "Si durante el procedimiento se realiza una acción terapéutica (polipectomía, ligadura de várices, detención de hemostasia), solo se codifica la acción terapéutica endoscópica: la endoscopia queda implícita como vía de acceso.",
      "Una endoscopia utilizada como acceso quirúrgico puede estar incluida en el código del procedimiento: no agregar automáticamente un código de endoscopia; comprobar la estructura de la clasificación.",
    ],
  },
  {
    id: "acceso",
    titulo: "No codificar automáticamente el acceso",
    puntos: [
      "No agregar un código simplemente porque el cirujano realizó incisión, apertura, cierre, exposición o el acceso habitual.",
      "El acceso habitual de una operación generalmente está integrado en el procedimiento.",
    ],
  },
  {
    id: "biopsia",
    titulo: "Biopsias",
    puntos: [
      "No confundir la biopsia (obtener tejido para diagnóstico) con la escisión o resección de una lesión (puede ser el tratamiento definitivo). El informe operatorio debe determinar qué se realizó realmente.",
      "Biopsia por congelación y resección definitiva en el mismo acto (ej.: tumorectomía o mastectomía): solo se codifica la resección/extirpación definitiva.",
      "Biopsia cerrada, endoscópica o percutánea: se aplica el código específico de biopsia cerrada del órgano correspondiente (ej.: 33.24 biopsia bronquial cerrada).",
    ],
  },
  {
    id: "no-quirurgicos-uci",
    titulo: "Procedimientos no quirúrgicos / cuidados críticos",
    puntos: [
      "Por el perfil de atención de cuidados intensivos e intermedios, ciertos procedimientos no quirúrgicos son de registro obligatorio por su impacto en la complejidad de cada caso.",
      "Ventilación mecánica invasiva 96.70–96.73 (no incluye la ventilación intraoperatoria de rutina).",
      "Soporte hemodinámico / trombolisis 99.10 (inyección o infusión de agente trombolítico en ACV o evento coronario).",
      "Transfusión de hemoderivados 99.00–99.09 (especificar el tipo: concentrado de hematíes 99.04, plaquetas 99.05, factores de coagulación 99.06).",
      "Cateterismo central / accesos 38.93 (vía venosa central o catéter de presión venosa, periférico o central; cateterismo umbilical en unidades de cuidados intensivos).",
    ],
  },
  {
    id: "no-codificables",
    titulo: "Procedimientos no codificables y concordancia con la documentación",
    puntos: [
      "No se registran en la hoja de egreso como procedimientos médicos las actividades de enfermería de rutina: baño en cama, colocación de sonda nasogástrica, administración de medicamentos orales o intravenosos no trombolíticos.",
      "El codificador clínico debe validar la concordancia entre el reporte postoperatorio del cirujano (o la hoja de evolución en UCI) y los códigos asignados.",
      "Evitar asumir procedimientos no descritos explícitamente en el expediente clínico.",
    ],
  },
  {
    id: "fracturas",
    titulo: "Reducción de fracturas",
    puntos: [
      "El código identifica sitio, tipo de reducción, fijación y técnica. Sitios: fractura mandibular, alveolar, facial, húmero, radio, cúbito, carpiano, metacarpiano, falanges de mano, fémur, tibia, peroné y falanges del pie.",
      "Ejemplo: 79.31 reducción abierta de fractura con fijación interna, húmero.",
    ],
  },
  {
    id: "cambio-diagnostico",
    titulo: "Por qué cambia un diagnóstico",
    puntos: [
      "La visualización directa en cirugía y el resultado de patología (biopsia) pueden modificar el diagnóstico inicial: el diagnóstico postoperatorio puede diferir del preoperatorio (ej.: apendicitis aguda → divertículo de Meckel o quiste de ovario roto; hernia inguinal simple → estrangulada).",
    ],
  },
  {
    id: "seleccion-codigos",
    titulo: "Selección de códigos CIE-9-MC",
    puntos: [
      "No es correcto seleccionar un código solamente porque: aparece frecuentemente en el hospital, corresponde al diagnóstico, lo proporciona un buscador de Internet, aparece en una tabla extranjera o coincide con el nombre coloquial de la cirugía.",
    ],
  },
  {
    id: "control-calidad",
    titulo: "Control de calidad (cinco comprobaciones)",
    puntos: [
      "Antes de cerrar un proceso de verificación de codificación:",
      "1. El procedimiento está documentado en el informe postoperatorio.",
      "2. El código corresponde al procedimiento realmente realizado.",
      "3. Se comprobó la estructura anatómica.",
      "4. Se comprobó el abordaje y la técnica.",
      "5. Se revisó la Lista Tabular CIE-9-MC de El Salvador y sus instrucciones.",
    ],
  },
];

export type TipoErrorCIE9 = "incorrecto" | "faltante" | "duplicado";

export interface EjemploErrorCIE9 {
  tipo: TipoErrorCIE9;
  procedimiento: string;
  /** Código registrado (o los códigos duplicados). */
  registrado: string;
  /** Código que faltó, solo en omisiones. */
  faltante?: string;
  error: string;
}

/**
 * Ejemplos de errores frecuentes de la presentación del MINSAL (diapositivas de «Códigos
 * incorrectos», «Procedimiento faltante» y «Procedimientos duplicados»). Son ejemplos de
 * capacitación tal como los presenta el MINSAL, no un catálogo de reglas automáticas.
 */
export const EJEMPLOS_ERRORES_CIE9: EjemploErrorCIE9[] = [
  { tipo: "incorrecto", procedimiento: "Apendicectomía", registrado: "47.1", error: "Procedimiento incorrecto" },
  { tipo: "incorrecto", procedimiento: "Colecistectomía laparoscópica", registrado: "51.2", error: "Código no específico" },
  { tipo: "incorrecto", procedimiento: "Colecistectomía abierta", registrado: "51.23", error: "Técnica incorrecta" },
  { tipo: "incorrecto", procedimiento: "Colonoscopia", registrado: "45.13", error: "Procedimiento equivocado" },
  { tipo: "incorrecto", procedimiento: "Colonoscopia diagnóstica", registrado: "45.2", error: "Falta especificidad del procedimiento" },
  { tipo: "incorrecto", procedimiento: "Tiroidectomía subtotal", registrado: "06.1", error: "Código incorrecto" },
  { tipo: "incorrecto", procedimiento: "Tiroidectomía total", registrado: "6.4", error: "Tipo incorrecto" },
  { tipo: "incorrecto", procedimiento: "Biopsia hepática percutánea", registrado: "50.1", error: "Código no específico" },
  { tipo: "incorrecto", procedimiento: "Histerectomía vaginal", registrado: "68.4", error: "Vía quirúrgica incorrecta" },
  { tipo: "incorrecto", procedimiento: "Gastrectomía parcial", registrado: "43.6", error: "Error de procedimiento" },
  { tipo: "incorrecto", procedimiento: "Histerectomía abdominal total", registrado: "68.3", error: "Error de especificidad" },
  { tipo: "incorrecto", procedimiento: "Artroscopia de rodilla", registrado: "80.2", error: "Código general" },
  { tipo: "incorrecto", procedimiento: "Artroscopia hombro", registrado: "80.26", error: "Articulación incorrecta" },
  { tipo: "incorrecto", procedimiento: "Laringoscopia", registrado: "31.42", error: "Código erróneo" },
  { tipo: "incorrecto", procedimiento: "Laparoscopia diagnóstica", registrado: "54.2", error: "Código inespecífico" },
  { tipo: "incorrecto", procedimiento: "Endoscopia digestiva alta", registrado: "45.1", error: "Falta especificación" },
  { tipo: "incorrecto", procedimiento: "Cateterismo cardíaco", registrado: "88.56", error: "Procedimiento incorrecto" },
  { tipo: "incorrecto", procedimiento: "Cateterismo cardíaco derecho", registrado: "37.2", error: "Código general" },
  { tipo: "incorrecto", procedimiento: "Biopsia de mama (¿abierta, cerrada?)", registrado: "85.1", error: "Código incompleto" },
  { tipo: "faltante", procedimiento: "Colecistectomía + colangiografía", registrado: "51.23", faltante: "87.53", error: "Procedimiento secundario omitido" },
  { tipo: "faltante", procedimiento: "Colonoscopia con biopsia", registrado: "45.23", faltante: "45.25", error: "La biopsia no debe codificarse aparte: está implícita en el código" },
  { tipo: "faltante", procedimiento: "Endoscopia + hemostasia", registrado: "45.13", faltante: "44.43", error: "Falta procedimiento terapéutico" },
  { tipo: "faltante", procedimiento: "Laparotomía + resección intestinal", registrado: "54.11", faltante: "45.62", error: "Falta resección" },
  { tipo: "faltante", procedimiento: "Cesárea + ligadura tubárica", registrado: "74.1", faltante: "66.39", error: "Procedimiento adicional omitido" },
  { tipo: "faltante", procedimiento: "Mastectomía + biopsia ganglio", registrado: "85.41", faltante: "40.23", error: "Falta procedimiento linfático" },
  { tipo: "faltante", procedimiento: "Histerectomía + ooforectomía", registrado: "68.4", faltante: "65.5…", error: "Falta procedimiento ovárico" },
  { tipo: "faltante", procedimiento: "Artroscopia + reparación meniscal", registrado: "80.26", faltante: "81.47", error: "Reparación no registrada" },
  { tipo: "faltante", procedimiento: "Endoscopia + dilatación esofágica", registrado: "45.13", faltante: "42.92", error: "Falta procedimiento terapéutico" },
  { tipo: "faltante", procedimiento: "Angiografía + angioplastia", registrado: "88.5", faltante: "36.01", error: "Falta procedimiento intervencionista" },
  { tipo: "duplicado", procedimiento: "Colonoscopia", registrado: "45.23 + 45.23", error: "Duplicación" },
  { tipo: "duplicado", procedimiento: "Endoscopia digestiva", registrado: "45.13 + 45.13", error: "Código repetido" },
  { tipo: "duplicado", procedimiento: "Colecistectomía", registrado: "51.23 + 51.23", error: "Duplicación" },
  { tipo: "duplicado", procedimiento: "Cateterismo cardíaco", registrado: "37.21 + 37.21", error: "Repetición" },
  { tipo: "duplicado", procedimiento: "Laparoscopia", registrado: "54.21 + 54.21", error: "Código duplicado" },
  { tipo: "duplicado", procedimiento: "Artroscopia rodilla", registrado: "80.26 + 80.26", error: "Repetición" },
  { tipo: "duplicado", procedimiento: "Biopsia hepática", registrado: "50.11 + 50.11", error: "Código duplicado" },
  { tipo: "duplicado", procedimiento: "Biopsia de mama", registrado: "85.11 + 85.11", error: "Duplicación" },
  { tipo: "duplicado", procedimiento: "Colonoscopia con biopsia", registrado: "45.23 + 45.23", error: "Error duplicado" },
  { tipo: "duplicado", procedimiento: "Angiografía", registrado: "88.55 + 88.55", error: "Código repetido" },
];

/**
 * Convenciones de la lista tabular (Vol. 3, versión 2024, págs. 10–11): cómo leer el catálogo.
 * Las notas de cada código (`notas` en `cie9.ts`) usan estos términos.
 */
export const CONVENCIONES_LISTA_TABULAR_CIE9: { termino: string; significado: string }[] = [
  {
    termino: "NCOC",
    significado:
      "No clasificable bajo otro concepto. Debe usarse solo cuando el codificador carece de la información necesaria para codificar el término en una categoría más específica.",
  },
  { termino: "NEOM (NOEM)", significado: "No especificado de otra manera; equivale a «no especificado»." },
  {
    termino: "[L]",
    significado:
      "Al final de un término: procedimiento que no está en la versión inglesa, muy frecuente en la práctica diaria y que los clínicos españoles consideraron importante incluir.",
  },
  { termino: "[ ]", significado: "Corchetes: encierran sinónimos, textos alternativos o frases explicativas." },
  {
    termino: "( )",
    significado:
      "Paréntesis: encierran palabras suplementarias que pueden estar presentes o ausentes sin afectar el código asignado.",
  },
  {
    termino: ":",
    significado: "Dos puntos: siguen a un término incompleto que necesita uno de los modificadores que le siguen para asignarse a una categoría.",
  },
  { termino: "}", significado: "Llave: encierra una serie de términos, cada uno modificado por la definición a la derecha de la llave." },
  { termino: "§", significado: "Antes de un código: nota al pie aplicable a todas sus subdivisiones." },
  { termino: "*", significado: "Antes de una sección, categoría o subcategoría: es nueva." },
  { termino: "+", significado: "Antes de una sección, categoría o subcategoría: sufrió alguna modificación." },
  { termino: "Incluye:", significado: "Debajo de un título: define mejor o ejemplifica el contenido de la categoría." },
  { termino: "Excluye:", significado: "Los términos que siguen se codifican en otro lugar, como se indica en cada caso." },
  {
    termino: "Codificar además:",
    significado:
      "Instrucción de codificar cada componente de un procedimiento cuando se realizan en el mismo momento, o de codificar el uso de procedimientos o equipos adicionales especiales (ej.: 39.21 → derivación cardiopulmonar 39.61).",
  },
  {
    termino: "Códigos con letra (00.A1, 51.7B…)",
    significado: "Ampliaciones de la versión de El Salvador, presentes en el catálogo tal como las publica el MINSAL.",
  },
  {
    termino: "13.2 + 13.71",
    significado: "Códigos compuestos de oftalmología, tal como los publica el MINSAL: se registran juntos.",
  },
];
