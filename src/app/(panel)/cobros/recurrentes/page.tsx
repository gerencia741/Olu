import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarRecurrentes } from '@/lib/datos/cobros-recurrentes.ts';
import { dineroExacto, fechaEn } from '@/lib/formato.ts';
import { ESTADOS_RECURRENTE } from '@/cobros/recurrentes.ts';

export const dynamic = 'force-dynamic';

export default async function Recurrentes({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const sp = await searchParams;
  const estado = sp.estado && sp.estado in ESTADOS_RECURRENTE ? sp.estado : undefined;
  const { filas, resumen } = await listarRecurrentes(ctx, estado);
  const zona = ctx.empresa.zonaHoraria;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Cotizaciones y cobros</h1>
          <p className="subtitulo">Cobros que se repiten: olú crea uno cada periodo, le manda el enlace al cliente y, si guardó su tarjeta, la cobra solo.</p>
        </div>
        <div className="fila-acciones">
          <Link className="boton" href="/cobros/recurrentes/nuevo">
            Nuevo cobro recurrente
          </Link>
        </div>
      </div>

      <nav className="pestanas">
        <Link href="/cobros?tipo=COTIZACION">Cotizaciones</Link>
        <Link href="/cobros?tipo=COBRO">Cobros</Link>
        <Link href="/cobros/recurrentes" className="activo">
          Recurrentes
        </Link>
      </nav>

      <div className="tarjetas">
        <div className="tarjeta destacada">
          <div className="rotulo">Ingreso recurrente al mes</div>
          <div className="valor">{dineroExacto(resumen.mensual, ctx.empresa.moneda)}</div>
          <div className="nota">
            {resumen.activos} {resumen.activos === 1 ? 'cobro activo' : 'cobros activos'}, llevado a un mes
          </div>
        </div>
      </div>

      <div className="pestanas-listas">
        <Link href="/cobros/recurrentes" className={!estado ? 'activa' : ''}>
          Todos
        </Link>
        {Object.entries(ESTADOS_RECURRENTE).map(([k, v]) => (
          <Link key={k} href={`/cobros/recurrentes?estado=${k}`} className={estado === k ? 'activa' : ''}>
            {v}
          </Link>
        ))}
      </div>

      {filas.length === 0 ? (
        <p className="vacio panel">
          {estado ? 'No hay ninguno en este estado.' : 'Todavía no hay cobros recurrentes.'} Sirven para mensualidades, planes de mantenimiento,
          cuotas o suscripciones.
        </p>
      ) : (
        <table className="tabla panel">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Título</th>
              <th className="num">Monto</th>
              <th>Cuándo</th>
              <th>Próximo</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.id}>
                <td>
                  <Link href={`/contactos/${f.contacto.id}`}>{f.contacto.nombre}</Link>
                </td>
                <td>
                  <Link href={`/cobros/recurrentes/${f.id}`}>{f.titulo}</Link>
                  {f.tarjeta && <div className="tenue">{f.tarjeta}</div>}
                  {f.ultimoError && f.estado === 'ACTIVO' && <div className="error-texto">Revisar: {f.ultimoError}</div>}
                </td>
                <td className="num">{dineroExacto(f.total, f.moneda)}</td>
                <td>
                  {f.cuando}
                  {f.cuotas ? <div className="tenue">{`${f.emitidos} de ${f.cuotas}`}</div> : null}
                </td>
                <td>{f.proximoEn ? fechaEn(f.proximoEn, zona) : <span className="tenue">—</span>}</td>
                <td>
                  <span className={`estado-doc ${f.estado}`}>{ESTADOS_RECURRENTE[f.estado as keyof typeof ESTADOS_RECURRENTE] ?? f.estado}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
