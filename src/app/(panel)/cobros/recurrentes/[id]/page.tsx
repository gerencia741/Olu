import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarRecurrente } from '@/lib/datos/cobros-recurrentes.ts';
import { dineroExacto, fechaEn } from '@/lib/formato.ts';
import { ESTADOS_RECURRENTE } from '@/cobros/recurrentes.ts';
import { nombreEstado } from '@/cobros/reglas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { cambiarEstado, emitir, quitarTarjeta } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function VerRecurrente({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const { id } = await params;
  const r = await cargarRecurrente(ctx, id);
  if (!r) notFound();
  const zona = ctx.empresa.zonaHoraria;
  const vivo = r.estado === 'ACTIVO' || r.estado === 'PAUSADO';
  const pagados = r.documentos.filter((d) => d.estado === 'PAGADO').length;

  return (
    <>
      <p className="miga">
        <Link href="/cobros/recurrentes">Cobros recurrentes</Link> / {r.titulo}
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>
            {r.titulo} <span className={`estado-doc ${r.estado}`}>{ESTADOS_RECURRENTE[r.estado as keyof typeof ESTADOS_RECURRENTE] ?? r.estado}</span>
          </h1>
          <p className="subtitulo">
            <Link href={`/contactos/${r.contactoId}`}>{r.contactoNombre}</Link> · {dineroExacto(r.total, r.moneda)} · {r.cuando.toLowerCase()}
            {r.cuotas ? ` · ${r.emitidos} de ${r.cuotas} cobros` : ` · ${r.emitidos} emitidos, sin fin`}
          </p>
        </div>
        {vivo && (
          <div className="fila-acciones">
            <Link className="boton secundario" href={`/cobros/recurrentes/${r.id}/editar`}>
              Editar
            </Link>
          </div>
        )}
      </div>

      {r.ultimoError && vivo && <p className="error panel relleno">Lo último que salió mal: {r.ultimoError}</p>}

      <div className="tarjetas">
        <div className="tarjeta destacada">
          <div className="rotulo">Próximo cobro</div>
          <div className="valor">{r.proximoEn ? fechaEn(r.proximoEn, zona) : '—'}</div>
          <div className="nota">{r.estado === 'PAUSADO' ? 'En pausa' : r.proximoEn ? 'Sale a las 8:00' : 'No quedan cobros'}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Cómo se cobra</div>
          <div className="valor">{r.tarjeta ?? (r.canal ? r.canal.nombre : 'A mano')}</div>
          <div className="nota">
            {r.tarjeta
              ? 'Tarjeta guardada: se carga sola'
              : r.cobroAutomatico
                ? 'Al pagar con tarjeta, queda guardada'
                : r.canal
                  ? 'Se manda el enlace'
                  : 'Sin canal: manda tú el enlace'}
          </div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Pagados</div>
          <div className="valor">
            {pagados} de {r.documentos.length}
          </div>
          <div className="nota">cobros emitidos</div>
        </div>
      </div>

      {vivo && (
        <section className="panel relleno fila-acciones">
          {r.estado === 'ACTIVO' && <Formulario accion={emitir.bind(null, r.id)} boton="Emitir el próximo ahora" className="en-linea" />}
          {r.estado === 'ACTIVO' ? (
            <Formulario accion={cambiarEstado.bind(null, r.id, 'PAUSAR')} boton="Pausar" className="en-linea" />
          ) : (
            <Formulario accion={cambiarEstado.bind(null, r.id, 'REANUDAR')} boton="Reanudar" className="en-linea" />
          )}
          {r.tarjeta && (
            <Formulario
              accion={quitarTarjeta.bind(null, r.id)}
              boton="Quitar la tarjeta"
              className="en-linea"
              confirmar="¿Quitar la tarjeta guardada? Los próximos cobros se mandarán con enlace."
            />
          )}
          <Formulario accion={cambiarEstado.bind(null, r.id, 'CANCELAR')} boton="Cancelar el cobro recurrente"
            className="en-linea peligro"
            confirmar="¿Cancelar este cobro recurrente? No salen más cobros y no se puede reactivar (los ya emitidos siguen abiertos)."
          />
        </section>
      )}

      <h2>Cobros emitidos</h2>
      {r.documentos.length === 0 ? (
        <p className="vacio panel">Todavía no sale ninguno.</p>
      ) : (
        <table className="tabla panel">
          <thead>
            <tr>
              <th>#</th>
              <th>Cobro</th>
              <th>Emitido</th>
              <th>Vence</th>
              <th>Estado</th>
              <th className="num">Total</th>
              <th className="num">Pagado</th>
            </tr>
          </thead>
          <tbody>
            {r.documentos.map((d) => (
              <tr key={d.id}>
                <td>{d.periodo}</td>
                <td>
                  <Link href={`/cobros/${d.id}`}>{d.numero}</Link>
                </td>
                <td>{fechaEn(d.creadoEn, zona)}</td>
                <td>{d.venceEn ? fechaEn(d.venceEn, zona) : '—'}</td>
                <td>
                  <span className={`estado-doc ${d.estado}`}>{nombreEstado(d.estado)}</span>
                </td>
                <td className="num">{dineroExacto(d.total, r.moneda)}</td>
                <td className="num">{dineroExacto(d.pagado, r.moneda)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
