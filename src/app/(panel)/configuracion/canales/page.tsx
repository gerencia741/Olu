import { headers } from 'next/headers';
import { exigirPermiso, puede } from '@/lib/contexto.ts';
import { listarCanales } from '@/lib/datos/canales.ts';
import { TIPOS_CANAL } from '@/canales/comun.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { IconoCanal } from '../../conversaciones/IconoCanal.tsx';
import { FormularioCanal } from './FormularioCanal.tsx';
import { activar, eliminar, guardar, simular } from './acciones.ts';

export const dynamic = 'force-dynamic';

async function urlPublica(): Promise<string> {
  if (process.env.URL_PUBLICA) return process.env.URL_PUBLICA.replace(/\/$/, '');
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host') ?? 'localhost:3000';
  const protocolo = h.get('x-forwarded-proto') ?? (host.startsWith('localhost') ? 'http' : 'https');
  return `${protocolo}://${host}`;
}

export default async function ConfigCanales() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const { canales, responsables } = await listarCanales(ctx);
  const base = await urlPublica();

  return (
    <>
      <p className="subtitulo">
        Por dónde te escriben los clientes. Lo que llega cae en Conversaciones; si quien escribe no está en el CRM, se crea
        como contacto.
      </p>

      {canales.length === 0 && <p className="vacio panel">Todavía no hay canales.</p>}

      <div className="lista-canales">
        {canales.map((c) => (
          <section key={c.id} className={`panel canal${c.activo ? '' : ' inactivo'}`}>
            <header className="cabecera-canal">
              <IconoCanal tipo={c.tipo} />
              <div>
                <strong>{c.nombre}</strong>
                <div className="tenue">
                  {TIPOS_CANAL[c.tipo]}
                  {c.tipo !== 'PRUEBA' && ` · ${c.tipo === 'CORREO' ? c.identificador : `ID ${c.identificador}`}`}
                  {' · '}
                  {c.responsable ? `contactos nuevos para ${c.responsable}` : 'contactos nuevos sin responsable'}
                  {!c.activo && ' · desactivado'}
                </div>
              </div>
              <div className="fila-acciones" style={{ marginLeft: 'auto' }}>
                <form action={activar.bind(null, c.id, !c.activo)}>
                  <button type="submit" className="secundario">
                    {c.activo ? 'Desactivar' : 'Activar'}
                  </button>
                </form>
                {puede(ctx, 'ELIMINAR') && (
                  <form action={eliminar.bind(null, c.id)}>
                    <button type="submit" className="peligro">
                      Eliminar
                    </button>
                  </form>
                )}
              </div>
            </header>

            {c.tipo === 'WHATSAPP' && c.verifyToken && (
              <div className="datos-webhook">
                <p>En Meta → WhatsApp → Configuración → Webhook, pega estos datos y suscríbete al campo <code>messages</code>:</p>
                <dl>
                  <dt>URL de devolución de llamada</dt>
                  <dd>
                    <code>{`${base}/api/canales/${c.id}/whatsapp`}</code>
                  </dd>
                  <dt>Token de verificación</dt>
                  <dd>
                    <code>{c.verifyToken}</code>
                  </dd>
                </dl>
              </div>
            )}

            {(c.tipo === 'MESSENGER' || c.tipo === 'INSTAGRAM') && c.verifyToken && (
              <div className="datos-webhook">
                <p>
                  En Meta for Developers → tu app → {c.tipo === 'MESSENGER' ? 'Messenger' : 'Instagram'} → Webhooks, pega estos datos y
                  suscribe la {c.tipo === 'MESSENGER' ? 'página' : 'cuenta'} a <code>messages</code>
                  {c.tipo === 'MESSENGER' ? (
                    <>
                      , <code>messaging_postbacks</code> y <code>message_deliveries</code>
                    </>
                  ) : (
                    <>
                      {' '}y <code>messaging_seen</code>
                    </>
                  )}
                  . El cliente tiene que escribir primero; después se le puede responder durante 24 h
                  {c.agenteHumano ? ' (7 días el equipo, con Human Agent)' : ''}.
                </p>
                <dl>
                  <dt>URL de devolución de llamada</dt>
                  <dd>
                    <code>{`${base}/api/canales/${c.id}/meta`}</code>
                  </dd>
                  <dt>Token de verificación</dt>
                  <dd>
                    <code>{c.verifyToken}</code>
                  </dd>
                </dl>
              </div>
            )}

            {c.tipo === 'CORREO' && (
              <p className="tenue datos-webhook">
                El buzón se revisa con el botón «Revisar correo» de Conversaciones, o cada pocos minutos si el servidor tiene
                configurado el cron (<code>/api/canales/correo</code>). La primera revisión solo marca el punto de partida: no
                importa correos viejos.
              </p>
            )}

            <details className="editar-canal">
              <summary>Editar</summary>
              <FormularioCanal canal={c} responsables={responsables} accion={guardar.bind(null, c.id)} />
            </details>

            {c.tipo === 'PRUEBA' && c.activo && (
              <details className="editar-canal" open>
                <summary>Simular un mensaje entrante</summary>
                <Formulario accion={simular.bind(null, c.id)} boton="Recibir mensaje" limpiarAlGuardar>
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`sim-${c.id}-de`}>Teléfono o correo de quien escribe</label>
                      <input id={`sim-${c.id}-de`} name="de" required placeholder="0991234567" />
                    </div>
                    <div className="campo">
                      <label htmlFor={`sim-${c.id}-nombre`}>Nombre (si es nuevo)</label>
                      <input id={`sim-${c.id}-nombre`} name="nombre" />
                    </div>
                  </div>
                  <div className="campo">
                    <label htmlFor={`sim-${c.id}-mensaje`}>Mensaje</label>
                    <textarea id={`sim-${c.id}-mensaje`} name="mensaje" rows={2} required />
                  </div>
                </Formulario>
              </details>
            )}
          </section>
        ))}
      </div>

      <h2>Agregar canal</h2>
      <div className="panel" style={{ padding: 18 }}>
        <FormularioCanal responsables={responsables} accion={guardar.bind(null, null)} />
      </div>
    </>
  );
}
