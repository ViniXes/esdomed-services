/*
 * Extrae de SIMMOW la lista real de DEPARTAMENTO / PAÍS y, para cada uno, sus MUNICIPIOS
 * (el select p_dept y el p_muni que se llena al elegirlo). Sirve para que services escriba
 * el país y el municipio de los pacientes extranjeros tal como SIMMOW los tiene.
 *
 * CÓMO USARLO (no guarda nada en SIMMOW; solo lee y cambia el select en pantalla):
 *  1. Abrir en SIMMOW el formulario de "Ingreso / Edición de Egreso" (el que tiene los
 *     selects de Departamento y Municipio), con cualquier paciente o uno nuevo.
 *  2. Abrir la consola del navegador (F12 → Console), pegar TODO este archivo y Enter.
 *  3. Esperar ~1-2 minutos (va imprimiendo "Departamento X: N municipios").
 *  4. Al terminar se descarga solo "residencia-simmow.json" (y queda en window.__residenciaSimmow).
 *     Enviar ese archivo.
 *  Después de correrlo, recargar la página antes de llenar un paciente real.
 */
(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const dept = document.querySelector('[name="p_dept"]');
  const muni = document.querySelector('[name="p_muni"]');
  if (!dept || !muni) {
    console.error('No se encontraron los selects p_dept / p_muni: abra el formulario de Egreso.');
    return;
  }
  const fire = (el) =>
    ['input', 'change', 'blur', 'keyup'].forEach((e) => {
      try { el.dispatchEvent(new Event(e, { bubbles: true })); } catch (_) {}
    });
  const opciones = (sel) =>
    [...sel.options].map((o) => ({ valor: o.value, texto: (o.textContent || '').replace(/\s+/g, ' ').trim() }));
  const firma = (sel) => opciones(sel).map((o) => o.valor + '|' + o.texto).join('~');

  const departamentos = opciones(dept).filter((o) => o.valor !== '');
  console.log(`Departamentos/países en SIMMOW: ${departamentos.length}`);

  const resultado = [];
  for (const d of departamentos) {
    const antes = firma(muni);
    dept.value = d.valor;
    fire(dept);

    // Espera a que el select de municipio se llene: cambia y se queda estable 2 lecturas seguidas.
    const inicio = Date.now();
    let previa = null;
    let estables = 0;
    while (Date.now() - inicio < 8000) {
      await sleep(250);
      const ahora = firma(muni);
      estables = ahora === previa ? estables + 1 : 0;
      previa = ahora;
      const cambio = ahora !== antes;
      if (estables >= 2 && (cambio || Date.now() - inicio > 3000)) break;
    }

    const municipios = opciones(muni).filter((o) => o.valor !== '');
    resultado.push({ departamento: d, municipios });
    console.log(`Departamento ${d.valor} - ${d.texto}: ${municipios.length} municipios`);
  }

  const salida = {
    extraido: new Date().toISOString(),
    pagina: location.href.split('?')[0],
    departamentos: resultado,
  };
  window.__residenciaSimmow = salida;

  const blob = new Blob([JSON.stringify(salida, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'residencia-simmow.json';
  document.body.appendChild(a);
  a.click();
  a.remove();
  console.log('Listo: se descargó residencia-simmow.json. Recargue la página antes de llenar un paciente.');
})();
