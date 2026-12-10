import Link from 'next/link';
import { notFound } from 'next/navigation';
import { empresaPlataforma, exigirAdminPlataforma } from '@/lib/datos/plataforma.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { ESTADOS_SUSCRIPCION } from '@/plataforma/planes.ts';
import { plantillaDe } from '@/nucleo/plantillas.ts';
import { fecha } from '@/lib/formato.ts';
import { ajustar } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

const dia = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : '');

export default async function ConsolaEmpresa({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const e = await empresaPlataforma(await exigirAdminPlataforma(), id);
  if (!e) notFound();
  const s = e.suscripcion;

  return (
    <>
      <p className="miga">
        <Link href="/plataforma">← Empresas</Link>
      </p>
      <h1>{e.nombre}</h1>
      <p className="subtitulo">
        {plantillaDe(e.industria).nombre} · alta el {fecha(e.creadoEn)} · {e.efectivo.bloqueada ? 'Bloqueada' : 'Con acceso'}
        {e.efectivo.aviso ? ` · ${e.efectivo.aviso}` : ''}
      </p>

      <div className="dos-columnas">
        <section className="panel">
          <h2>Suscripción</h2>
          {s ? (
            <Formulario accion={ajustar.bind(null, e.id)}>
              <div className="pareja">
                <div className="campo">
                  <label htmlFor="plan">Plan</label>
                  <select id="plan" name="plan" defaultValue={s.plan.codigo}>
                    {e.planes.map((p) => (
                      <option key={p.codigo} value={p.codigo}>
                        {p.nombre}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor="estado">Estado</label>
                  <select id="estado" name="estado" defaultValue={s.estado}>
                    {Object.entries(ESTADOS_SUSCRIPCION).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="pareja">
                <div className="campo">
                  <label htmlFor="pruebaHasta">Prueba hasta</label>
                  <input id="pruebaHasta" name="pruebaHasta" type="date" defaultValue={dia(s.pruebaHasta)} />
                </div>
                <div className="campo">
                  <label htmlFor="periodoHasta">Pagado hasta</label>
                  <input id="periodoHasta" name="periodoHasta" type="date" defaultValue={dia(s.periodoHasta)} />
                  <small className="ayuda">Vacío en una activa: sin vencimiento.</small>
                </div>
              </div>
              <div className="campo">
                <label htmlFor="nota">Nota</label>
                <input id="nota" name="nota" defaultValue={s.nota ?? ''} placeholder="Ej.: pagó por transferencia el 10 dic" />
              </div>
              {s.stripeSuscripcionId && (
                <p className="aviso-suave">
                  Paga con Stripe ({s.stripeSuscripcionId}). Stripe vuelve a escribir el estado y la fecha cada vez que
                  avisa un cambio; una suspensión puesta aquí sí se respeta.
                </p>
              )}
            </Formulario>
          ) : (
            <p className="error">Esta empresa no tiene suscripción.</p>
          )}
        </section>

        <section className="panel">
          <h2>Usuarios</h2>
          <ul className="lista-simple">
            {e.membresias.map((m) => (
              <li key={m.id} className={m.activo ? '' : 'tenue'}>
                {m.usuario.nombre} · {m.rol.nombre}
                <br />
                <small className="tenue">
                  {m.usuario.email}
                  {m.activo ? '' : ' · inactivo'}
                </small>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="panel">
        <h2>Historial de la suscripción</h2>
        {e.auditoria.length ? (
          <ul className="lista-simple">
            {e.auditoria.map((a) => (
              <li key={a.id}>
                <small className="tenue">{fecha(a.creadoEn)} · {a.accion === 'SUSCRIPCION_STRIPE' ? 'Stripe' : 'Consola'}</small>
                <br />
                {a.detalle}
              </li>
            ))}
          </ul>
        ) : (
          <p className="tenue">Sin cambios todavía.</p>
        )}
      </section>
    </>
  );
}
