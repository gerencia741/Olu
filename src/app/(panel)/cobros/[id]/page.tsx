import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarDocumento } from '@/lib/datos/cobros.ts';
import { dineroExacto, fechaEn } from '@/lib/formato.ts';
import { METODOS, METODOS_MANUALES, nombreEstado, numeroVisible, TIPOS, type Metodo, type TipoDocumento } from '@/cobros/reglas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { EliminarConAviso } from '@/componentes/EliminarConAviso.tsx';
import { HojaDocumento } from '@/componentes/HojaDocumento.tsx';
import { BotonImprimir } from '@/componentes/BotonImprimir.tsx';
import { anular, cobrar, duplicar, eliminar, emitir, enviar, oportunidad, quitar, registrarPago, responder } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function VerDocumento({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const { id } = await params;
  const d = await cargarDocumento(ctx, id);
  if (!d) notFound();
  const esCobro = d.tipo === 'COBRO';
  const borrador = d.estado === 'BORRADOR';
  const abierto = esCobro && (d.estado === 'PENDIENTE' || d.estado === 'PARCIAL');
  const cliente = `${d.contacto.nombres} ${d.contacto.apellidos}`.trim();
  const mensaje = esCobro
    ? `Hola ${d.contacto.nombres}, te comparto el cobro ${d.numeroVisible} por ${dineroExacto(d.saldo, d.moneda)}. Puedes verlo y pagarlo aquí: ${d.enlace}`
    : `Hola ${d.contacto.nombres}, te comparto la cotización ${d.numeroVisible}. Puedes revisarla y aceptarla aquí: ${d.enlace}`;
  const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: ctx.empresa.zonaHoraria }).format(new Date());

  return (
    <>
      <p className="miga no-imprimir">
        <Link href={`/cobros?tipo=${d.tipo}`}>{esCobro ? 'Cobros' : 'Cotizaciones'}</Link> / {d.numeroVisible}
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>
            {TIPOS[d.tipo]} {d.numeroVisible} <span className={`estado-doc ${d.estado}`}>{nombreEstado(d.estado)}</span>
          </h1>
          <p className="subtitulo">
            Para <Link href={`/contactos/${d.contacto.id}`}>{cliente}</Link>
            {d.autor && ` · hecha por ${d.autor}`}
            {d.origen && (
              <>
                {' · sale de '}
                <Link href={`/cobros/${d.origen.id}`}>{numeroVisible(d.origen.tipo as TipoDocumento, d.origen.numero)}</Link>
              </>
            )}
            {d.derivados.map((x) => (
              <span key={x.id}>
                {' · '}
                <Link href={`/cobros/${x.id}`}>{numeroVisible(x.tipo as TipoDocumento, x.numero)}</Link> ({nombreEstado(x.estado).toLowerCase()})
              </span>
            ))}
          </p>
        </div>
        <div className="fila-acciones">
          {borrador && (
            <Link className="boton secundario" href={`/cobros/${d.id}/editar`}>
              Editar
            </Link>
          )}
          <form action={duplicar.bind(null, d.id)}>
            <button type="submit" className="secundario">
              Duplicar
            </button>
          </form>
          {!esCobro && !borrador && d.estado !== 'RECHAZADA' && (
            <Link className="boton secundario" href={`/contratos/nuevo?cotizacion=${d.id}`}>
              Hacer contrato
            </Link>
          )}
          {!esCobro && !borrador && d.estado !== 'RECHAZADA' && (
            <form action={cobrar.bind(null, d.id)}>
              <button type="submit">Crear cobro</button>
            </form>
          )}
          <BotonImprimir />
        </div>
      </div>

      <div className="dos-columnas">
        <HojaDocumento d={{ ...d, numero: d.numeroVisible, tipoNombre: TIPOS[d.tipo], empresa: ctx.empresa.nombre, cliente, zona: ctx.empresa.zonaHoraria }} />

        <div className="no-imprimir" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          {borrador ? (
            <section className="panel relleno">
              <h2>Es un borrador</h2>
              <p className="nota">El cliente no lo puede ver todavía. Cuando esté listo, márcalo y mándale el enlace.</p>
              <Formulario accion={emitir.bind(null, d.id)} boton={esCobro ? 'Dejar listo para cobrar' : 'Dejar lista para enviar'} />
              <EliminarConAviso accion={eliminar.bind(null, d.id)} pregunta="¿Borrar este borrador?" texto="Borrar borrador" />
            </section>
          ) : (
            d.estado !== 'ANULADO' && (
              <section className="panel relleno">
                <h2>Mandar al cliente</h2>
                <p className="nota">
                  Enlace: <a href={d.enlace} target="_blank" rel="noreferrer">{d.enlace}</a>
                </p>
                {d.canales.length ? (
                  <Formulario accion={enviar.bind(null, d.id)} boton="Enviar">
                    <div className="campo">
                      <label htmlFor="e-canal">Por</label>
                      <select id="e-canal" name="canalId">
                        {d.canales.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="campo">
                      <label htmlFor="e-texto">Mensaje</label>
                      <textarea id="e-texto" name="texto" rows={4} defaultValue={mensaje} />
                    </div>
                  </Formulario>
                ) : (
                  <p className="tenue">
                    Copia el enlace y mándalo por donde quieras, o <Link href="/configuracion/canales">conecta un canal</Link> para enviarlo desde aquí.
                  </p>
                )}
                {d.enviadoEn && <p className="tenue">Último envío: {fechaEn(d.enviadoEn, ctx.empresa.zonaHoraria)}</p>}
              </section>
            )
          )}

          {!esCobro && d.estado === 'ENVIADA' && (
            <section className="panel relleno">
              <h2>¿Qué respondió?</h2>
              <p className="nota">El cliente puede aceptarla en el enlace. Si te lo dijo por otro lado, márcalo aquí.</p>
              <div className="fila-acciones">
                <form action={responder.bind(null, d.id, true)}>
                  <button type="submit">Aceptada</button>
                </form>
                <form action={responder.bind(null, d.id, false)}>
                  <button type="submit" className="secundario">
                    Rechazada
                  </button>
                </form>
              </div>
            </section>
          )}

          {esCobro && !borrador && (
            <section className="panel relleno">
              <h2>Pagos</h2>
              {d.pagos.length === 0 ? (
                <p className="tenue">Sin pagos todavía.</p>
              ) : (
                <ul className="lista-simple">
                  {d.pagos.map((p) => (
                    <li key={p.id}>
                      <strong>{dineroExacto(p.monto, d.moneda)}</strong> · {p.metodoNombre} · {fechaEn(p.fecha, ctx.empresa.zonaHoraria)}
                      {p.referencia && <span className="tenue"> · {p.referencia}</span>}
                      {p.registradoPor && <span className="tenue"> · registró {p.registradoPor.usuario.nombre}</span>}
                      {METODOS_MANUALES.includes(p.metodo as Metodo) && (
                        <EliminarConAviso accion={quitar.bind(null, d.id, p.id)} pregunta="¿Quitar este pago? Úsalo solo si se registró por error." texto="Quitar" />
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {abierto && (
                <>
                  <h3>Registrar un pago</h3>
                  <Formulario accion={registrarPago.bind(null, d.id)} boton="Registrar pago">
                    <div className="pareja">
                      <div className="campo">
                        <label htmlFor="p-monto">Monto</label>
                        <input id="p-monto" name="monto" inputMode="decimal" defaultValue={d.saldo.toFixed(2)} required />
                      </div>
                      <div className="campo">
                        <label htmlFor="p-metodo">Cómo pagó</label>
                        <select id="p-metodo" name="metodo">
                          {METODOS_MANUALES.map((m) => (
                            <option key={m} value={m}>
                              {METODOS[m]}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="campo">
                        <label htmlFor="p-fecha">Fecha</label>
                        <input id="p-fecha" name="fecha" type="date" defaultValue={hoy} max={hoy} />
                      </div>
                      <div className="campo">
                        <label htmlFor="p-ref">Referencia</label>
                        <input id="p-ref" name="referencia" maxLength={200} placeholder="N.º de comprobante" />
                      </div>
                    </div>
                  </Formulario>
                </>
              )}
              {(d.estado === 'PENDIENTE') && d.pagos.length === 0 && (
                <EliminarConAviso accion={anular.bind(null, d.id)} pregunta="¿Anular este cobro? El cliente ya no podrá pagarlo." texto="Anular cobro" />
              )}
            </section>
          )}

          <section className="panel relleno">
            <h2>Oportunidad</h2>
            <form action={oportunidad.bind(null, d.id)} className="fila-acciones">
              <select name="oportunidadId" defaultValue={d.oportunidadId ?? ''} aria-label="Oportunidad">
                <option value="">Ninguna</option>
                {d.oportunidades.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.titulo}
                  </option>
                ))}
              </select>
              <button type="submit" className="secundario">
                Cambiar
              </button>
            </form>
            {d.oportunidad && (
              <p className="tenue">
                Ligada a <Link href={`/oportunidades/${d.oportunidad.id}`}>{d.oportunidad.titulo}</Link>. Las automatizaciones de pago la usan.
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
