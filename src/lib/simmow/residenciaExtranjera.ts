/**
 * Residencia de pacientes que no viven en El Salvador.
 *
 * El FIEH trae para ellos el departamento y municipio del otro país (ej.: «Jutiapa» / «Asunción
 * Mita», nacionalidad «Guatemalteca»). En SIMMOW el select de departamento no tiene los
 * departamentos de otros países: tiene un valor por PAÍS (15 Guatemala, 16 Honduras,
 * 17 Nicaragua, 18 Costa Rica, 19 Panamá, 20 Otros Países, 21 Salvadoreño Residente Exterior) y,
 * al elegirlo, el municipio se llena con la lista de ese país. Si se escribía «Jutiapa», SIMMOW no
 * lo encontraba y se quedaba en Ahuachapán (la primera opción).
 *
 * Listas reales de SIMMOW (extraídas de egresosRecord.php el 2026-12-09):
 *  - Honduras, Nicaragua, Costa Rica, Panamá, Otros Países y Salvadoreño Residente Exterior tienen
 *    UN solo municipio, con el mismo nombre del país.
 *  - Guatemala tiene 18: «Guatemala» (genérico), «Jutiapa GT» con sus 14 municipios y «Chiquimula GT»
 *    con Camotán y Concepción Las Minas (los dos departamentos que limitan con El Salvador). Un
 *    paciente de cualquier otro lugar de Guatemala va en «Guatemala».
 */

/** Los 14 departamentos de El Salvador — lista fija, no cambia. */
export const DEPARTAMENTOS_EL_SALVADOR = [
  "Ahuachapán",
  "Santa Ana",
  "Sonsonate",
  "Chalatenango",
  "La Libertad",
  "San Salvador",
  "Cuscatlán",
  "La Paz",
  "Cabañas",
  "San Vicente",
  "Usulután",
  "San Miguel",
  "Morazán",
  "La Unión",
] as const;

function normalizar(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function esDepartamentoSalvadoreno(valor: string): boolean {
  const n = normalizar(valor);
  return DEPARTAMENTOS_EL_SALVADOR.some((d) => normalizar(d) === n);
}

/** Países con valor propio en el select de departamento de SIMMOW (nombre como en SIMMOW). */
const PAISES_SIMMOW: { pais: string; gentilicio: RegExp }[] = [
  { pais: "Guatemala", gentilicio: /^guatemalte(co|ca)s?$|^guatemala$/ },
  { pais: "Honduras", gentilicio: /^hondure[ñn][oa]s?$|^honduras$/ },
  { pais: "Nicaragua", gentilicio: /^nicaragüense$|^nicaraguense$|^nicaragua$/ },
  { pais: "Costa Rica", gentilicio: /^costarricense$|^costa rica$/ },
  { pais: "Panamá", gentilicio: /^paname[ñn][oa]s?$|^panama$/ },
];

export const PAIS_OTROS_PAISES = "Otros Países";
export const PAIS_SALVADORENO_EXTERIOR = "Salvadoreño Residente Exterior";

/** Municipios de Guatemala que SIMMOW tiene, por departamento (nombres como los escribe SIMMOW, sin el « GT»). */
const MUNICIPIOS_GUATEMALA_SIMMOW: Record<string, string[]> = {
  Jutiapa: [
    "Agua Blanca", "Asuncion Mita", "Atescatempa", "Comapa", "Conguaco", "El Adelanto", "El Progreso",
    "Jalpatagua", "Jerez", "Moyuta", "Quezada", "Santa Catarina Mita", "Yupiltepeque", "Zapotitlan",
  ],
  Chiquimula: ["Camotan", "Concepción Las Minas"],
};

/** Municipio de SIMMOW para un paciente de Guatemala. */
export function municipioGuatemala(departamentoGt: string, municipio: string): string {
  const mun = normalizar(municipio);
  const dep = normalizar(departamentoGt);
  for (const [depSimmow, lista] of Object.entries(MUNICIPIOS_GUATEMALA_SIMMOW)) {
    const hallado = lista.find((m) => normalizar(m) === mun);
    if (hallado) return hallado;
    // Del departamento, pero de un municipio que SIMMOW no lista: queda en el departamento.
    if (normalizar(depSimmow) === dep) return depSimmow;
  }
  return "Guatemala";
}

export interface ResidenciaResuelta {
  /** true cuando el departamento del FIEH se reemplazó por un país de SIMMOW. */
  reemplazado?: boolean;
  /** Valor para el campo «Departamento» de SIMMOW: departamento salvadoreño o país. */
  departamento: string;
  /** Municipio de SIMMOW cuando se reemplazó el departamento por un país (la lista del país es distinta). */
  distrito?: string;
  /** El departamento tal como venía en el FIEH (solo cuando se reemplazó por un país). */
  departamentoOriginal?: string;
  /** Aviso para el revisor cuando el país no se pudo determinar con certeza. */
  advertencia?: string;
}

/**
 * Decide el valor de «Departamento» para SIMMOW.
 * - Departamento salvadoreño → se deja igual.
 * - Otro (departamento de otro país) → el país según la nacionalidad; salvadoreño con residencia
 *   en el exterior → «Salvadoreño Residente Exterior»; país sin valor propio → «Otros Países».
 * - Departamento vacío: con nacionalidad extranjera se trata igual (país u «Otros Países»); sin
 *   nacionalidad, o salvadoreño, no se inventa nada.
 * Con país, también devuelve el municipio de SIMMOW (ver arriba las listas reales).
 */
export function resolverResidencia(
  departamento: string,
  nacionalidad: string,
  municipio = ""
): ResidenciaResuelta {
  const dep = departamento.trim();
  if (esDepartamentoSalvadoreno(dep)) return { departamento: dep };

  const nac = normalizar(nacionalidad);
  const salvadoreno = /^salvadore[ñn][oa]s?$|^el salvador$/.test(nac);
  // Sin departamento: solo se actúa con un extranjero (el SIS no le puso departamento porque no
  // lo tiene); sin nacionalidad o salvadoreño no se inventa nada.
  if (!dep && (!nac || salvadoreno)) return { departamento: "" };
  const origen = dep || "sin departamento";
  const conocido = PAISES_SIMMOW.find((p) => p.gentilicio.test(nac));
  if (conocido) {
    return {
      reemplazado: true,
      departamento: conocido.pais,
      departamentoOriginal: origen,
      distrito: conocido.pais === "Guatemala" ? municipioGuatemala(dep, municipio) : conocido.pais,
    };
  }
  if (salvadoreno) {
    return {
      reemplazado: true,
      departamento: PAIS_SALVADORENO_EXTERIOR,
      distrito: PAIS_SALVADORENO_EXTERIOR,
      departamentoOriginal: origen,
      advertencia: `Salvadoreño con residencia fuera del país («${origen}»): se eligió «${PAIS_SALVADORENO_EXTERIOR}». Revise municipio.`,
    };
  }
  return {
    reemplazado: true,
    departamento: PAIS_OTROS_PAISES,
    distrito: PAIS_OTROS_PAISES,
    departamentoOriginal: origen,
    advertencia: nac
      ? `Paciente de otro país (nacionalidad «${nacionalidad.trim()}», departamento «${origen}»): se eligió «${PAIS_OTROS_PAISES}».`
      : `El departamento «${dep}» no es de El Salvador y el FIEH no trae nacionalidad: se eligió «${PAIS_OTROS_PAISES}». Revise el país.`,
  };
}
