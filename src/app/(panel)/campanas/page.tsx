import Link from 'next/link';
import { exigirPermiso, puede, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { FueraDelPlan } from '@/componentes/FueraDelPlan.tsx';
import { listarCampanas } from '@/lib/datos/campanas.ts';
import { nombreEstado } from '@/campanas/reglas.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaCampanas() {
  const ctx = await exigirPermiso('CAMPANAS');
  if (!tieneAutomatizaciones(ctx)) {
    return (
      <>
        <h1>Campañas</h1>
        <FueraDelPlan funcion="Las campañas" plan={ctx.suscripcion.plan.nombre} puedePagar={puede(ctx, 'FACTURACION')} />
      </>
    );
  }
  const lista = await listarCampanas(ctx);
  const zona = ctx.empresa.zonaHoraria;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Campañas</h1>
          <p className="subtitulo">Un mismo mensaje por correo o WhatsApp a muchos contactos a la vez. Las respuestas llegan a Conversaciones.</p>
        </div>
        <div className="fila-acciones">
          <Link href="/campanas/plantillas" className="boton secundario">
            Correos con diseño
          </Link>
          <Link href="/campanas/nueva" className="boton">
            Nueva campaña
          </Link>
        </div>
      </div>

      {lista.length === 0 ? (
        <div className="panel relleno">
          <p className="nota">
            Todavía no hay campañas. Arma una, revisa a quiénes llega y envíala ahora o prográmala. Quien pida no recibir más
            queda fuera de las siguientes.
          </p>
        </div>
      ) : (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Campaña</th>
                <th>Canal</th>
                <th>Estado</th>
                <th className="num">Enviados</th>
                <th className="num">Respuestas</th>
                <th>Fecha</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/campanas/${c.id}`}>{c.nombre}</Link>
                  </td>
                  <td>{c.canal.nombre}</td>
                  <td>
                    <span className={`estado-campana ${c.estado}`}>{nombreEstado(c.estado)}</span>
                  </td>
                  <td className="num">{c.total ? `${c.enviados} de ${c.total}` : '—'}</td>
                  <td className="num">{c.total ? c.respuestas : '—'}</td>
                  <td className="tenue">
                    {mostrarFechaHora(c.iniciadaEn ?? c.programadaPara ?? c.creadoEn, zona)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
