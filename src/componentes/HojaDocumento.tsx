import { dineroExacto, fechaEn } from '@/lib/formato.ts';
import { aMonto, type Linea, type Totales } from '@/cobros/reglas.ts';

// La hoja de una cotización o un cobro, igual para el equipo y para el cliente.
// Se imprime (o se guarda como PDF) desde el navegador.

export interface DatosHoja {
  tipoNombre: string;
  numero: string;
  empresa: string;
  cliente: string;
  titulo: string;
  notas: string;
  moneda: string;
  creadoEn: Date;
  venceEn: Date | null;
  lineas: Linea[];
  calculo: Totales;
  pagado: number;
  /** Zona horaria de la empresa: las fechas se muestran en su día. */
  zona: string;
}

export function HojaDocumento({ d }: { d: DatosHoja }) {
  const m = (c: number) => dineroExacto(aMonto(c), d.moneda);
  const hayDescuento = d.lineas.some((l) => l.descuento > 0);
  const total = d.calculo.total;
  return (
    <article className="hoja-doc">
      <header>
        <div>
          <strong className="hoja-empresa">{d.empresa}</strong>
          <div className="tenue">Para: {d.cliente}</div>
        </div>
        <div className="hoja-numero">
          <div>{d.tipoNombre}</div>
          <strong>{d.numero}</strong>
          <div className="tenue">{fechaEn(d.creadoEn, d.zona)}</div>
          {d.venceEn && (
            <div className="tenue">
              {d.tipoNombre === 'Cotización' ? 'Válida hasta' : 'Vence'} {fechaEn(d.venceEn, d.zona)}
            </div>
          )}
        </div>
      </header>
      {d.titulo && <h2>{d.titulo}</h2>}
      <table className="tabla hoja-lineas">
        <thead>
          <tr>
            <th>Descripción</th>
            <th className="num">Cant.</th>
            <th className="num">Precio</th>
            {hayDescuento && <th className="num">Desc.</th>}
            <th className="num">Importe</th>
          </tr>
        </thead>
        <tbody>
          {d.lineas.map((l, i) => (
            <tr key={i}>
              <td>
                {l.descripcion}
                {l.impuesto > 0 && <span className="tenue"> · IVA {l.impuesto} %</span>}
              </td>
              <td className="num">{l.cantidad}</td>
              <td className="num">{dineroExacto(l.precio, d.moneda)}</td>
              {hayDescuento && <td className="num">{l.descuento ? `${l.descuento} %` : ''}</td>}
              <td className="num">{m(d.calculo.lineas[i]?.base ?? 0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="hoja-totales">
        <dt>Subtotal</dt>
        <dd>{m(d.calculo.subtotal)}</dd>
        {d.calculo.porTasa
          .filter((t) => t.tasa > 0)
          .map((t) => (
            <div key={t.tasa} style={{ display: 'contents' }}>
              <dt>IVA {t.tasa} %</dt>
              <dd>{m(t.impuesto)}</dd>
            </div>
          ))}
        <dt className="hoja-total">Total</dt>
        <dd className="hoja-total">{m(total)}</dd>
        {d.pagado > 0 && (
          <>
            <dt>Pagado</dt>
            <dd>{dineroExacto(d.pagado, d.moneda)}</dd>
            <dt>
              <strong>Falta</strong>
            </dt>
            <dd>
              <strong>{m(Math.max(0, total - Math.round(d.pagado * 100)))}</strong>
            </dd>
          </>
        )}
      </dl>
      {d.notas && <p className="hoja-notas">{d.notas}</p>}
      <p className="hoja-aviso tenue">Este documento no es una factura.</p>
    </article>
  );
}
