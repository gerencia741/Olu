import { exigirPermiso } from '@/lib/contexto.ts';
import { verProveedores } from '@/lib/datos/proveedores-pago.ts';
import { urlPublica } from '@/lib/datos/cobros.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { BotonConfirmar } from '@/componentes/BotonConfirmar.tsx';
import { activar, guardar, quitar } from './acciones.ts';

export const dynamic = 'force-dynamic';

function Estado({ tipo, activo, children }: { tipo: string; activo: boolean; children: React.ReactNode }) {
  return (
    <div className="fila-acciones">
      <span className={activo ? 'insignia ok' : 'insignia'}>{activo ? 'Conectado' : 'Pausado'}</span>
      <span className="tenue">{children}</span>
      <form action={activar.bind(null, tipo, !activo)} style={{ marginLeft: 'auto' }}>
        <button type="submit" className="secundario">
          {activo ? 'Pausar' : 'Reanudar'}
        </button>
      </form>
      <form action={quitar.bind(null, tipo)}>
        <BotonConfirmar className="peligro" pregunta="¿Quitar esta forma de pago? Los clientes ya no la verán en sus cobros.">
          Quitar
        </BotonConfirmar>
      </form>
    </div>
  );
}

export default async function ConfigCobros() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const p = await verProveedores(ctx);
  const base = urlPublica();

  return (
    <>
      <p className="subtitulo">
        Cómo te pagan tus clientes los cobros que les mandas. El dinero llega directo a tu cuenta: olú no lo toca ni cobra
        comisión. olú no emite facturas; la factura legal la sigues haciendo en tu sistema.
      </p>

      <section className="panel relleno">
        <h2>Tarjeta con Stripe</h2>
        <p className="nota">
          Para empresas en los países donde opera Stripe (no Ecuador). Usa tu propia cuenta: en Stripe → Desarrolladores →
          Claves de API, copia la <strong>clave secreta</strong> (o una restringida con escritura en «Checkout Sessions» y
          lectura en «Events»). Con una clave <code>sk_test_</code> todo queda en modo de prueba.
        </p>
        {p.STRIPE && (
          <Estado tipo="STRIPE" activo={p.STRIPE.activo}>
            Clave terminada en {p.STRIPE.clave}
            {p.STRIPE.prueba && ' · modo de prueba'}
          </Estado>
        )}
        <Formulario accion={guardar.bind(null, 'STRIPE')} boton={p.STRIPE ? 'Cambiar clave' : 'Conectar Stripe'}>
          <div className="campo">
            <label htmlFor="s-clave">Clave secreta</label>
            <input id="s-clave" name="claveSecreta" type="password" autoComplete="off" placeholder="sk_live_…" required />
          </div>
        </Formulario>
        <p className="ayuda">
          Opcional, para que un pago se marque aunque el cliente cierre la pestaña antes de volver: en Stripe → Webhooks, agrega{' '}
          <code>{`${base}/api/cobros/stripe/${ctx.empresaId}`}</code> con los eventos <code>checkout.session.completed</code> y <code>payment_intent.succeeded</code> (este último, para los cobros recurrentes con tarjeta guardada). Sin
          eso, olú igual revisa los pagos pendientes cada pocos minutos.
        </p>
      </section>

      <section className="panel relleno">
        <h2>PayPhone (Ecuador)</h2>
        <p className="nota">
          Tarjeta o saldo PayPhone. En PayPhone Developers crea una aplicación de tipo <strong>WEB</strong> con el dominio{' '}
          <code>{base.replace(/^https?:\/\//, '')}</code> y la URL de respuesta <code>{`${base}/pago/payphone`}</code>; luego copia
          el token y el Store ID.
        </p>
        {p.PAYPHONE && (
          <Estado tipo="PAYPHONE" activo={p.PAYPHONE.activo}>
            Token {p.PAYPHONE.token} · Store ID {p.PAYPHONE.storeId}
          </Estado>
        )}
        <Formulario accion={guardar.bind(null, 'PAYPHONE')} boton={p.PAYPHONE ? 'Cambiar datos' : 'Conectar PayPhone'}>
          <div className="pareja">
            <div className="campo">
              <label htmlFor="p-token">Token</label>
              <input id="p-token" name="token" type="password" autoComplete="off" required />
            </div>
            <div className="campo">
              <label htmlFor="p-store">Store ID</label>
              <input id="p-store" name="storeId" autoComplete="off" defaultValue={p.PAYPHONE?.storeId ?? ''} required />
            </div>
          </div>
        </Formulario>
      </section>

      <section className="panel relleno">
        <h2>Transferencia o depósito</h2>
        <p className="nota">El cliente ve estos datos en el cobro y te avisa; tú registras el pago cuando lo veas en tu banco.</p>
        {p.TRANSFERENCIA && (
          <Estado tipo="TRANSFERENCIA" activo={p.TRANSFERENCIA.activo}>
            Visible en los cobros
          </Estado>
        )}
        <Formulario accion={guardar.bind(null, 'TRANSFERENCIA')} boton="Guardar datos">
          <div className="campo">
            <label htmlFor="t-instr">Datos de la cuenta</label>
            <textarea
              id="t-instr"
              name="instrucciones"
              rows={5}
              defaultValue={p.TRANSFERENCIA?.instrucciones ?? ''}
              placeholder={'Banco Pichincha · Cuenta corriente 2100…\nTitular: …\nRUC: …\nEnvía el comprobante a pagos@tuempresa.com'}
              required
            />
          </div>
        </Formulario>
      </section>
    </>
  );
}
