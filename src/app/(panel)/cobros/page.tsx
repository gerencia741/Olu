import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarDocumentos } from '@/lib/datos/cobros.ts';
import { dineroExacto, fechaEn } from '@/lib/formato.ts';
import { ESTADOS, nombreEstado } from '@/cobros/reglas.ts';

export const dynamic = 'force-dynamic';

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

const ESTADOS_DE = {
  COTIZACION: ['BORRADOR', 'ENVIADA', 'ACEPTADA', 'RECHAZADA'],
  COBRO: ['BORRADOR', 'PENDIENTE', 'PARCIAL', 'PAGADO', 'ANULADO'],
} as const;

export default async function Cobros({ searchParams }: { searchParams: Promise<{ tipo?: string; estado?: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const sp = await searchParams;
  const tipo = sp.tipo === 'COTIZACION' ? 'COTIZACION' : 'COBRO';
  const estado = sp.estado && sp.estado in ESTADOS ? sp.estado : undefined;
  const { filas, resumen } = await listarDocumentos(ctx, { tipo, estado });
  const suma = (es: string[], campo: 'total' | 'pagado' | 'cantidad') => resumen.filter((r) => es.includes(r.estado)).reduce((s, r) => s + r[campo], 0);
  const moneda = ctx.empresa.moneda;
  const url = (p: { tipo?: string; estado?: string }) => `/cobros?${new URLSearchParams({ tipo: p.tipo ?? tipo, ...(p.estado ? { estado: p.estado } : {}) })}`;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Cotizaciones y cobros</h1>
          <p className="subtitulo">Mándale al cliente un enlace para aceptar la cotización o pagar. No son facturas: la factura legal la emites en tu sistema.</p>
        </div>
        <div className="fila-acciones">
          <Link className="boton secundario" href="/configuracion/cobros">
            Formas de pago
          </Link>
          <Link className="boton" href={`/cobros/nuevo?tipo=${tipo}`}>
            {tipo === 'COTIZACION' ? 'Nueva cotización' : 'Nuevo cobro'}
          </Link>
        </div>
      </div>

      <nav className="pestanas">
        <Link href={url({ tipo: 'COTIZACION' })} className={tipo === 'COTIZACION' ? 'activo' : ''}>
          Cotizaciones
        </Link>
        <Link href={url({ tipo: 'COBRO' })} className={tipo === 'COBRO' ? 'activo' : ''}>
          Cobros
        </Link>
        <Link href="/cobros/recurrentes">Recurrentes</Link>
      </nav>

      <div className="tarjetas">
        {tipo === 'COBRO' ? (
          <>
            <div className="tarjeta destacada">
              <div className="rotulo">Por cobrar</div>
              <div className="valor">{dineroExacto(suma(['PENDIENTE', 'PARCIAL'], 'total') - suma(['PENDIENTE', 'PARCIAL'], 'pagado'), moneda)}</div>
              <div className="nota">{plural(suma(['PENDIENTE', 'PARCIAL'], 'cantidad'), 'cobro abierto', 'cobros abiertos')}</div>
            </div>
            <div className="tarjeta">
              <div className="rotulo">Cobrado</div>
              <div className="valor">{dineroExacto(suma(['PAGADO', 'PARCIAL'], 'pagado'), moneda)}</div>
              <div className="nota">{plural(suma(['PAGADO'], 'cantidad'), 'pagado del todo', 'pagados del todo')}</div>
            </div>
          </>
        ) : (
          <>
            <div className="tarjeta destacada">
              <div className="rotulo">Esperando respuesta</div>
              <div className="valor">{dineroExacto(suma(['ENVIADA'], 'total'), moneda)}</div>
              <div className="nota">{plural(suma(['ENVIADA'], 'cantidad'), 'enviada', 'enviadas')}</div>
            </div>
            <div className="tarjeta">
              <div className="rotulo">Aceptadas</div>
              <div className="valor">{dineroExacto(suma(['ACEPTADA'], 'total'), moneda)}</div>
              <div className="nota">{plural(suma(['ACEPTADA'], 'cantidad'), 'cotización', 'cotizaciones')}</div>
            </div>
          </>
        )}
      </div>

      <div className="pestanas-listas">
        <Link href={url({})} className={!estado ? 'activa' : ''}>
          Todas
        </Link>
        {ESTADOS_DE[tipo].map((e) => (
          <Link key={e} href={url({ estado: e })} className={estado === e ? 'activa' : ''}>
            {nombreEstado(e)} ({suma([e], 'cantidad')})
          </Link>
        ))}
      </div>

      {filas.length === 0 ? (
        <p className="vacio panel">
          {estado ? 'No hay ninguno en este estado.' : tipo === 'COTIZACION' ? 'Todavía no hay cotizaciones.' : 'Todavía no hay cobros.'} También puedes
          crearlos desde la ficha de un contacto o una oportunidad.
        </p>
      ) : (
        <table className="tabla panel">
          <thead>
            <tr>
              <th>Número</th>
              <th>Cliente</th>
              <th>Título</th>
              <th>Estado</th>
              <th className="num">Total</th>
              {tipo === 'COBRO' && <th className="num">Falta</th>}
              <th>{tipo === 'COTIZACION' ? 'Válida hasta' : 'Vence'}</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((d) => (
              <tr key={d.id}>
                <td>
                  <Link href={`/cobros/${d.id}`}>{d.numeroVisible}</Link>
                </td>
                <td>
                  <Link href={`/contactos/${d.contacto.id}`}>{`${d.contacto.nombres} ${d.contacto.apellidos}`.trim()}</Link>
                </td>
                <td>{d.titulo || <span className="tenue">—</span>}</td>
                <td>
                  <span className={`estado-doc ${d.estado}`}>{nombreEstado(d.estado)}</span>
                </td>
                <td className="num">{dineroExacto(d.total, d.moneda)}</td>
                {tipo === 'COBRO' && <td className="num">{d.estado === 'ANULADO' ? '' : dineroExacto(Math.max(0, d.total - d.pagado), d.moneda)}</td>}
                <td>{d.venceEn ? fechaEn(d.venceEn, ctx.empresa.zonaHoraria) : <span className="tenue">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
