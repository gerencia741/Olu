import { cargarContexto, puede } from '@/lib/contexto.ts';
import { resumenSuscripcion } from '@/lib/datos/suscripcion.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { dolares, ESTADOS_SUSCRIPCION } from '@/plataforma/planes.ts';
import { fecha } from '@/lib/formato.ts';
import { elegir, portal } from './acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaSuscripcion({ searchParams }: { searchParams: Promise<{ pago?: string; cambio?: string }> }) {
  const ctx = await cargarContexto();
  const sp = await searchParams;
  const s = ctx.suscripcion;

  if (!puede(ctx, 'FACTURACION')) {
    return (
      <>
        <h1>Plan y pago</h1>
        <div className="panel relleno">
          <p>{s.bloqueada ? s.aviso : `${ctx.empresa.nombre} usa el plan ${s.plan.nombre}.`}</p>
          <p className="tenue">El plan y los pagos los ve quien administra la cuenta.</p>
        </div>
      </>
    );
  }

  const r = await resumenSuscripcion(ctx);
  const actual = r.planes.find((p) => p.codigo === r.planActual);

  return (
    <>
      <h1>Plan y pago</h1>
      <p className="subtitulo">Se cobra por cada usuario activo, cada mes. Puedes cambiar de plan cuando quieras.</p>

      {sp.pago === 'ok' && <p className="aviso">Listo: Stripe confirmó el pago. El plan se actualiza en unos segundos.</p>}
      {sp.cambio === 'ok' && <p className="aviso">Plan cambiado. Stripe ajusta el cobro en proporción a los días.</p>}
      {s.bloqueada && <p className="error">{s.aviso} Tus datos siguen intactos.</p>}

      <div className="tarjetas compactas">
        <div className="tarjeta">
          <div className="rotulo">Plan</div>
          <div className="valor">{s.plan.nombre}</div>
          <div className="nota">{ESTADOS_SUSCRIPCION[s.estado]}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Usuarios activos</div>
          <div className="valor">{r.activos}</div>
          <div className="nota">{s.plan.maxUsuarios == null ? 'Sin tope' : `Hasta ${s.plan.maxUsuarios}`}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">{s.estado === 'CORTESIA' ? 'Costo' : 'Al mes'}</div>
          <div className="valor">{s.estado === 'CORTESIA' ? 'Sin costo' : actual ? dolares(actual.mensual) : '—'}</div>
          <div className="nota">
            {s.estado === 'PRUEBA' && r.pruebaHasta
              ? `Prueba hasta el ${fecha(r.pruebaHasta)}`
              : r.periodoHasta
                ? `${s.estado === 'ACTIVA' ? 'Próximo cobro' : 'Pagado hasta'} el ${fecha(r.periodoHasta)}`
                : ''}
          </div>
        </div>
      </div>

      {r.cobro && r.conCliente && (
        <div className="pago-portal">
          <p className="tenue">Tarjeta, facturas y cancelación se manejan en Stripe.</p>
          <Formulario accion={portal} boton="Abrir pagos en Stripe" className="formulario en-linea" />
        </div>
      )}

      {!r.cobro && (
        <p className="aviso-suave">
          El pago en línea todavía no está activo. Para contratar o cambiar de plan, escríbenos y lo activamos a mano.
        </p>
      )}

      <h2>Planes</h2>
      <ul className="planes">
        {r.planes.map((p) => {
          const esActual = p.codigo === r.planActual && s.estado !== 'PRUEBA' && s.estado !== 'CORTESIA' && !s.bloqueada;
          return (
            <li key={p.codigo} className={`panel ${p.codigo === r.planActual ? 'actual' : ''}`}>
              <h3>{p.nombre}</h3>
              <p className="precio">
                {dolares(p.precioUsuario)} <small>por usuario al mes</small>
              </p>
              <p>{p.descripcion}</p>
              <ul className="incluye">
                <li>{p.maxUsuarios == null ? 'Usuarios sin tope' : `Hasta ${p.maxUsuarios} usuarios`}</li>
                <li className={p.automatizaciones ? '' : 'no'}>Automatizaciones y campañas</li>
                <li className={p.modulos ? '' : 'no'}>Módulos por industria</li>
              </ul>
              <p className="tenue">
                Con {r.activos} usuario{r.activos === 1 ? '' : 's'}: <strong>{dolares(p.mensual)} al mes</strong>
              </p>
              {esActual ? (
                <p className="etiqueta-actual">Tu plan</p>
              ) : p.noAlcanza ? (
                <p className="tenue">Tienes más usuarios activos de los que permite.</p>
              ) : r.cobro && p.pagable ? (
                <Formulario
                  accion={elegir.bind(null, p.codigo)}
                  boton={r.conStripe ? `Cambiar a ${p.nombre}` : s.estado === 'PRUEBA' && !s.bloqueada ? 'Elegir y dejar la tarjeta' : 'Contratar'}
                  className="formulario"
                />
              ) : null}
            </li>
          );
        })}
      </ul>
      {s.estado === 'PRUEBA' && !s.bloqueada && r.cobro && (
        <p className="tenue">
          Al elegir un plan durante la prueba, el primer cobro se hace cuando termina la prueba, no antes.
        </p>
      )}
    </>
  );
}
