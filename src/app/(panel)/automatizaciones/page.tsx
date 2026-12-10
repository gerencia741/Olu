import Link from 'next/link';
import { exigirPermiso, puede, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { FueraDelPlan } from '@/componentes/FueraDelPlan.tsx';
import { listarAutomatizaciones } from '@/lib/datos/automatizaciones.ts';
import { RECETAS } from '@/automatizaciones/recetas.ts';
import { activar } from './acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaAutomatizaciones() {
  const ctx = await exigirPermiso('CONFIGURAR');
  if (!tieneAutomatizaciones(ctx)) {
    return (
      <>
        <h1>Automatizaciones</h1>
        <FueraDelPlan funcion="Las automatizaciones" plan={ctx.suscripcion.plan.nombre} puedePagar={puede(ctx, 'FACTURACION')} />
      </>
    );
  }
  const lista = await listarAutomatizaciones(ctx);

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Automatizaciones</h1>
          <p className="subtitulo">Cuando pase algo, olú hace el trabajo repetitivo: responder, asignar, recordar, dar seguimiento.</p>
        </div>
        <Link href="/automatizaciones/nueva" className="boton">
          Nueva automatización
        </Link>
      </div>

      {lista.length > 0 && (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Automatización</th>
                <th>Cuándo empieza</th>
                <th className="num">En curso</th>
                <th className="num">Completadas</th>
                <th className="num">Con error</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((a) => (
                <tr key={a.id}>
                  <td>
                    <Link href={`/automatizaciones/${a.id}`}>{a.nombre}</Link>
                    <div className="tenue">
                      {a.pasos} paso{a.pasos === 1 ? '' : 's'}
                    </div>
                  </td>
                  <td>{a.disparador}</td>
                  <td className="num">{a.enCurso}</td>
                  <td className="num">{a.terminadas}</td>
                  <td className="num">{a.fallidas ? <span className="texto-alerta">{a.fallidas}</span> : 0}</td>
                  <td>
                    <form action={activar.bind(null, a.id, !a.activa)}>
                      <button type="submit" className={a.activa ? 'interruptor encendido' : 'interruptor'} aria-pressed={a.activa}>
                        {a.activa ? 'Activa' : 'Pausada'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>{lista.length ? 'Ideas para empezar' : 'Empieza con una de estas'}</h2>
      <div className="tarjetas">
        {RECETAS.map((r) => (
          <Link key={r.clave} href={`/automatizaciones/nueva?receta=${r.clave}`} className="tarjeta enlace-tarjeta">
            <strong>{r.titulo}</strong>
            <div className="nota">{r.descripcion}</div>
          </Link>
        ))}
      </div>
    </>
  );
}
