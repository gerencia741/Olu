import { leerDocumentoPublico } from '@/lib/datos/cobros-publico.ts';
import { HojaDocumento } from '@/componentes/HojaDocumento.tsx';
import { BotonImprimir } from '@/componentes/BotonImprimir.tsx';
import { dineroExacto } from '@/lib/formato.ts';
import { aMonto, nombreEstado, TIPOS } from '@/cobros/reglas.ts';
import { pagar, quitarTarjeta, responder } from './acciones.ts';
import { BotonPagar, Responder } from './Botones.tsx';

export const dynamic = 'force-dynamic';
// Que el enlace no se filtre a otros sitios; PayPhone solo necesita el origen.
export const metadata = { title: 'Documento', robots: { index: false }, referrer: 'origin' };

export default async function DocumentoPublico({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ pago?: string; respondido?: string; tarjeta?: string }>;
}) {
  const { token } = await params;
  const { pago, respondido, tarjeta } = await searchParams;
  const d = await leerDocumentoPublico(token);
  if (!d) {
    return (
      <main className="acceso">
        <div className="caja">
          <h1>Enlace no válido</h1>
          <p className="error">No encontramos este documento. Revisa que el enlace esté completo o pide uno nuevo.</p>
        </div>
      </main>
    );
  }
  const pagable = d.falta > 0 && (d.estado === 'PENDIENTE' || d.estado === 'PARCIAL');
  const formas = d.formas.stripe || d.formas.payphone || d.formas.transferencia;

  return (
    <main className="publico-doc">
      <div className="publico-doc-barra fila-acciones no-imprimir">
        <span className={`estado-doc ${d.estado}`}>{nombreEstado(d.estado)}</span>
        <span style={{ marginLeft: 'auto' }}>
          <BotonImprimir />
        </span>
      </div>

      {pago === 'ok' && (
        <p className="aviso no-imprimir" role="status">
          ¡Gracias! Recibimos tu pago.
        </p>
      )}
      {pago === 'revisando' && (
        <p className="aviso no-imprimir" role="status">
          Estamos confirmando tu pago con el banco; esta página se actualiza en unos minutos.
        </p>
      )}
      {pago === 'fallo' && (
        <p className="error no-imprimir" role="alert">
          El pago no se completó. No se te cobró; puedes intentarlo de nuevo.
        </p>
      )}
      {respondido && (
        <p className="aviso no-imprimir" role="status">
          Listo, {d.empresa} ya tiene tu respuesta.
        </p>
      )}

      {tarjeta === 'quitada' && (
        <p className="aviso no-imprimir" role="status">
          Listo: ya no se cobrará a tu tarjeta. Los próximos cobros te llegarán con un enlace para pagar.
        </p>
      )}

      <HojaDocumento d={{ ...d, tipoNombre: TIPOS[d.tipo] }} />

      {d.recurrente && (
        <section className="panel relleno no-imprimir recurrente-publico">
          <p>
            <strong>Cobro recurrente:</strong> {d.recurrente.cuando.charAt(0).toLowerCase() + d.recurrente.cuando.slice(1)}.
          </p>
          {d.recurrente.tarjeta && d.recurrente.activo && (
            <form action={quitarTarjeta.bind(null, token)} className="fila-acciones">
              <span>Se cobra solo a tu {d.recurrente.tarjeta}.</span>
              <button type="submit" className="secundario">
                Quitar mi tarjeta
              </button>
            </form>
          )}
          {pagable && d.recurrente.guardaTarjeta && d.formas.stripe && (
            <p className="tenue">
              Si pagas con tarjeta, quedará guardada y los próximos cobros se cargarán solos. Puedes quitarla cuando quieras desde
              este enlace.
            </p>
          )}
        </section>
      )}

      {d.puedeResponder && (
        <section className="panel relleno no-imprimir">
          <h2>¿Aceptas esta cotización?</h2>
          <Responder aceptar={responder.bind(null, token, true)} rechazar={responder.bind(null, token, false)} />
        </section>
      )}

      {pagable && (
        <section className="panel relleno no-imprimir">
          <h2>Pagar {dineroExacto(aMonto(d.falta), d.moneda)}</h2>
          {!formas && <p className="nota">Escríbele a {d.empresa} para saber cómo pagar.</p>}
          <div className="formas-pago">
            {d.formas.stripe && <BotonPagar accion={pagar.bind(null, token, 'STRIPE')} texto="Pagar con tarjeta" />}
            {d.formas.payphone && <BotonPagar accion={pagar.bind(null, token, 'PAYPHONE')} texto="Pagar con PayPhone" className={d.formas.stripe ? 'secundario' : undefined} />}
          </div>
          {d.formas.transferencia && (
            <div className="transferencia">
              <h3>Transferencia o depósito</h3>
              <p className="vista-mensaje">{d.formas.transferencia}</p>
              <p className="tenue">Cuando transfieras, avísale a {d.empresa}; ellos marcan el cobro como pagado.</p>
            </div>
          )}
        </section>
      )}
      <p className="pie-acceso no-imprimir">Enviado con olú</p>
    </main>
  );
}
