"use client";

import { MOTIVOS_LICENCIA, type DatosControlLicencia } from "@/lib/tramites/controlLicencia";

interface Props {
  licencias: DatosControlLicencia[];
}

const marca = (si: boolean) => (si ? "X" : "");

/** Caben ~26 letras monoespaciadas a 9 pt; un nombre más largo se achica (y, si hace falta, baja de línea). */
const estiloNombre = (nombre: string): React.CSSProperties | undefined =>
  nombre.length <= 26 ? undefined : { fontSize: `${Math.max(6.5, (9 * 26) / nombre.length).toFixed(2)}pt`, whiteSpace: "normal", lineHeight: 1.05 };

/** Una copia del formato (la de RRHH y la de jefatura son idénticas). */
function Copia({ d }: { d: DatosControlLicencia }) {
  return (
    <div className="copia">
      <header className="titulo">
        <p>MINISTERIO DE SALUD</p>
        <p className="negrita">Hospital Nacional El Salvador</p>
        <p className="negrita control">CONTROL DE LICENCIA</p>
      </header>

      <div className="datos">
        <span>Código de Marcación:</span>
        <span className="valor linea">{d.codigo}</span>
        <span>Dependencia:</span>
        <span className="valor linea">{d.dependencia}</span>
        <span>Nombre del Empleado:</span>
        <span className="valor linea" style={estiloNombre(d.nombre)}>
          {d.nombre}
        </span>
      </div>

      <p className="negrita bloque">Tiene Licencia para retirarse de sus labores:</p>
      <div className="sueldo">
        <span className="negrita">Con sueldo</span>
        <span className="valor caja">{marca(d.conSueldo)}</span>
        <span className="negrita derecha">Sin Sueldo</span>
        <span className="valor caja">{marca(!d.conSueldo)}</span>
      </div>

      <p className="negrita bloque">Tiempo Total</p>
      <div className="tiempo">
        <span className="derecha">Días</span>
        <span className="valor celda">{d.dias}</span>
        <span className="derecha">Horas</span>
        <span className="valor celda">{d.horas}</span>
        <span className="derecha">Minutos</span>
        <span className="valor celda">{d.minutos}</span>
      </div>
      <div className="fechas">
        <span className="negrita">Fecha:</span>
        <span className="valor">{d.fechaInicio}</span>
        <span className="chica negrita">Hora de inicio:</span>
        <span className="valor derecha">{d.horaInicio}</span>
        <span className="negrita">Fecha:</span>
        <span className="valor">{d.fechaFin}</span>
        <span className="chica negrita">Hora de finalización:</span>
        <span className="valor derecha">{d.horaFin}</span>
      </div>

      <p className="negrita bloque">Por Motivos:</p>
      <div className="motivos">
        {MOTIVOS_LICENCIA.izquierda.map(([id, etiqueta], i) => {
          const [idDer, etiquetaDer] = MOTIVOS_LICENCIA.derecha[i];
          return (
            <div key={id} className="motivo-fila">
              <span className="negrita">{etiqueta}</span>
              <span className="valor caja">{marca(d.motivo === id)}</span>
              <span className="negrita">{etiquetaDer}</span>
              <span className="valor caja">{marca(d.motivo === idDer)}</span>
            </div>
          );
        })}
      </div>

      <div className="lugar">
        <span>San Salvador,</span>
        <span className="valor linea negrita izquierda">{d.emision}</span>
      </div>

      <div className="firma firma-empleado">Firma del Empleado</div>
      <div className="firma firma-jefe">Jefe Inmediato</div>

      <footer className="pie">Este formulario aplica para Licencias hasta cinco días</footer>
    </div>
  );
}

/**
 * Réplica del formato "CONTROL DE LICENCIA" de RRHH. Cada permiso va en dos
 * copias lado a lado (izquierda Recurso Humanos, derecha Copia Jefatura) y
 * caben dos permisos por hoja carta. Debe montarse dentro de un elemento
 * `.formato-impresion` hijo directo de <body>.
 */
export function ControlLicenciaPrintLayout({ licencias }: Props) {
  const hojas: DatosControlLicencia[][] = [];
  for (let i = 0; i < licencias.length; i += 2) hojas.push(licencias.slice(i, i + 2));

  return (
    <div className="control-licencia">
      {hojas.map((par, h) => (
        <section key={h} className="hoja">
          {par.map((d, i) => (
            <div key={i} className="formato">
              <span className="lateral lateral-izq">RECURSO HUMANOS</span>
              <div className="copias">
                <Copia d={d} />
                <Copia d={d} />
              </div>
              <span className="lateral lateral-der">COPIA JEFATURA</span>
            </div>
          ))}
        </section>
      ))}

      <style jsx global>{`
        .control-licencia {
          color: #000;
          font-family: Calibri, Carlito, Arial, Helvetica, sans-serif;
          font-size: 9pt;
          line-height: 1.15;
        }
        .control-licencia p {
          margin: 0;
        }
        .control-licencia .hoja {
          box-sizing: border-box;
          width: 21.59cm;
          height: 27.94cm;
          padding: 0.95cm 0 0;
          background: #fff;
        }
        .control-licencia .formato {
          position: relative;
          width: 18.8cm;
          height: 12.6cm;
          margin: 0 auto 0.45cm;
        }
        .control-licencia .copias {
          display: grid;
          grid-template-columns: 1fr 1fr;
          height: 100%;
          border: 1.5px solid #000;
        }
        .control-licencia .copia {
          position: relative;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          padding: 0.2cm 0.3cm 0;
        }
        .control-licencia .copia + .copia {
          border-left: 1px solid #000;
        }
        .control-licencia .lateral {
          position: absolute;
          top: 50%;
          font-family: "Times New Roman", Times, serif;
          font-size: 8pt;
          font-weight: 700;
          letter-spacing: 0.02em;
          white-space: nowrap;
        }
        .control-licencia .lateral-izq {
          left: -0.3cm;
          transform: translate(-50%, -50%) rotate(-90deg);
        }
        .control-licencia .lateral-der {
          right: -0.3cm;
          transform: translate(50%, -50%) rotate(90deg);
        }
        .control-licencia .titulo {
          font-family: "Times New Roman", Times, serif;
          font-size: 10.5pt;
          line-height: 1.25;
          text-align: center;
        }
        .control-licencia .control {
          margin-top: 0.2cm;
        }
        .control-licencia .negrita {
          font-weight: 700;
        }
        .control-licencia .derecha {
          text-align: right;
        }
        .control-licencia .izquierda {
          text-align: left;
        }
        .control-licencia .chica {
          font-size: 7pt;
        }
        /* Lo que llena el sistema, en azul y monoespaciado como en el Excel de RRHH. */
        .control-licencia .valor {
          color: #0070c0;
          font-family: Consolas, "Liberation Mono", "Courier New", monospace;
          font-size: 9pt;
          text-align: center;
          white-space: nowrap;
          overflow: hidden;
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .control-licencia .linea {
          border-bottom: 1px solid #000;
        }
        .control-licencia .datos {
          display: grid;
          grid-template-columns: auto 1fr;
          column-gap: 0.3cm;
          row-gap: 0.06cm;
          margin-top: 0.05cm;
        }
        .control-licencia .datos > span {
          align-self: end;
        }
        .control-licencia .bloque {
          margin-top: 0.25cm;
        }
        .control-licencia .caja {
          box-sizing: border-box;
          height: 0.45cm;
          border: 1px solid #000;
          line-height: 0.45cm;
        }
        .control-licencia .sueldo {
          display: grid;
          grid-template-columns: auto 0.9cm 1fr 0.9cm;
          align-items: center;
          column-gap: 0.25cm;
          margin-top: 0.1cm;
          padding-right: 1.3cm;
        }
        .control-licencia .tiempo {
          display: grid;
          grid-template-columns: 0.9cm 1.75cm 1fr 1.75cm 1fr 1.9cm;
          align-items: end;
          margin-top: 0.05cm;
        }
        .control-licencia .celda {
          height: 0.5cm;
          border: 1px solid #000;
          border-bottom: 0;
          line-height: 0.45cm;
        }
        .control-licencia .fechas {
          display: grid;
          grid-template-columns: auto 1fr auto 1fr;
          border: 1.5px solid #000;
        }
        .control-licencia .fechas > span {
          padding: 0.04cm 0.08cm;
          align-self: stretch;
          display: flex;
          align-items: center;
        }
        .control-licencia .fechas > span.valor {
          justify-content: center;
        }
        .control-licencia .fechas > span.derecha {
          justify-content: flex-end;
        }
        .control-licencia .fechas > span:nth-child(-n + 4) {
          border-bottom: 1px solid #000;
        }
        .control-licencia .fechas > span:nth-child(4n + 2) {
          border-right: 1px solid #000;
        }
        .control-licencia .motivos {
          margin-top: 0.05cm;
        }
        .control-licencia .motivo-fila {
          display: grid;
          grid-template-columns: 2.3cm 0.9cm 1fr 0.9cm;
          align-items: center;
          column-gap: 0.25cm;
          white-space: nowrap;
        }
        .control-licencia .motivo-fila .caja {
          border-bottom: 0;
        }
        .control-licencia .motivo-fila:last-child .caja {
          border-bottom: 1px solid #000;
        }
        .control-licencia .lugar {
          display: grid;
          grid-template-columns: 2.6cm 1fr;
          align-items: end;
          margin-top: 0.3cm;
        }
        .control-licencia .firma {
          border-top: 1px solid #000;
          text-align: center;
        }
        .control-licencia .firma-empleado {
          width: 5.2cm;
          margin-top: 0.95cm;
          margin-left: -0.05cm;
        }
        .control-licencia .firma-jefe {
          width: 4.35cm;
          margin-top: 0.6cm;
          margin-left: auto;
        }
        .control-licencia .pie {
          margin: auto -0.3cm 0;
          padding: 0.06cm 0;
          border-top: 1px solid #000;
          font-size: 8pt;
          font-weight: 700;
          text-align: center;
        }

        @media screen {
          .control-licencia {
            display: grid;
            gap: 0.6cm;
          }
          .control-licencia .hoja {
            box-shadow: 0 10px 15px -3px rgb(0 0 0 / 0.1);
          }
        }

        /* Solo quedan las hojas: el layout del dashboard (h-screen, overflow
           hidden) recortaría todo lo que pase de la primera. */
        @media print {
          @page {
            size: letter;
            margin: 0;
          }
          body > *:not(.formato-impresion) {
            display: none !important;
          }
          html,
          body {
            height: auto !important;
            overflow: visible !important;
            background: #fff !important;
          }
          .control-licencia .hoja + .hoja {
            break-before: page;
          }
        }
      `}</style>
    </div>
  );
}
