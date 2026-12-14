import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { cargarContacto } from '@/lib/datos/contactos.ts';
import { dinero, ETIQUETA_ESTADO, fecha } from '@/lib/formato.ts';
import { FormularioContacto } from '../FormularioContacto.tsx';
import { eliminar } from '../acciones.ts';
import { Historial } from '../../actividades/Historial.tsx';
import { NuevaActividad } from '../../actividades/NuevaActividad.tsx';
import { NuevaConversacion } from '../../conversaciones/NuevaConversacion.tsx';
import { IconoCanal } from '../../conversaciones/IconoCanal.tsx';
import { iniciar } from '../../conversaciones/acciones.ts';
import { haceCuanto } from '@/nucleo/fechas.ts';
import { AgendarCita } from '../../agenda/AgendarCita.tsx';
import { ListaCitas } from '../../agenda/ListaCitas.tsx';
import { ESTADOS_POLIZA } from '@/modulos/seguros/reglas.ts';
import { dineroExacto, fechaEn } from '@/lib/formato.ts';
import { volverARecibir } from '../../campanas/acciones.ts';
import { documentosDeContacto } from '@/lib/datos/cobros.ts';
import { recurrentesDeContacto } from '@/lib/datos/cobros-recurrentes.ts';
import { contratosDeContacto } from '@/lib/datos/contratos.ts';
import { resenasDeContacto } from '@/lib/datos/resenas.ts';
import { nombreEstadoContrato } from '@/contratos/reglas.ts';
import { nombreEstado } from '@/cobros/reglas.ts';

export const dynamic = 'force-dynamic';

export default async function FichaContacto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirContexto();
  const [datos, documentos, recurrentes, contratos, resenas] = await Promise.all([
    cargarContacto(ctx, id),
    documentosDeContacto(ctx, id),
    recurrentesDeContacto(ctx, id),
    contratosDeContacto(ctx, id),
    resenasDeContacto(ctx, id),
  ]);
  if (!datos) notFound();
  const { contacto: c, oportunidades, defs, responsables, actividades, conversaciones, canales, citas, polizas } = datos;
  const ahora = new Date();
  const proximas = citas.filter((x) => x.fin >= ahora).reverse();
  const pasadas = citas.filter((x) => x.fin < ahora);

  return (
    <>
      <p className="miga"><Link href="/contactos">← Contactos</Link></p>
      <div className="encabezado-pagina">
        <div>
          <h1>{`${c.nombres} ${c.apellidos}`.trim()}</h1>
          <p className="subtitulo">Contacto desde {fecha(c.creadoEn)}</p>
        </div>
        <Link href={`/oportunidades/nueva?contacto=${c.id}`} className="boton">
          Nueva oportunidad
        </Link>
      </div>

      <div className="dos-columnas">
        <section>
          <h2 style={{ marginTop: 0 }}>Datos</h2>
          <FormularioContacto id={c.id} defs={defs} responsables={responsables} miMembresia={ctx.membresiaId} contacto={c} />
          {puede(ctx, 'ELIMINAR') && polizas?.length ? (
            <p className="tenue" style={{ marginTop: 28 }}>Tiene pólizas registradas: no se puede eliminar.</p>
          ) : puede(ctx, 'ELIMINAR') && (
            <form action={eliminar.bind(null, c.id)} style={{ marginTop: 28 }}>
              <button type="submit" className="peligro">Eliminar contacto y sus oportunidades</button>
            </form>
          )}
        </section>

        <section>
          <h2 style={{ marginTop: 0 }}>Oportunidades</h2>
          <div className="panel">
            {oportunidades.length === 0 ? (
              <p className="vacio">Sin oportunidades todavía.</p>
            ) : (
              <table>
                <tbody>
                  {oportunidades.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link href={`/oportunidades/${o.id}`}>{o.titulo}</Link>
                        <div className="tenue">
                          {o.embudo} · {o.etapa}
                        </div>
                      </td>
                      <td>
                        <span className={`etiqueta ${o.estado}`}>{ETIQUETA_ESTADO[o.estado]}</span>
                      </td>
                      <td className="num">{dinero(o.valor, ctx.empresa.moneda)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {polizas && (
            <>
              <h2>Pólizas</h2>
              <div className="panel">
                {polizas.length === 0 ? (
                  <p className="vacio">Sin pólizas emitidas.</p>
                ) : (
                  <table>
                    <tbody>
                      {polizas.map((p) => (
                        <tr key={p.id} className={p.estado === 'VIGENTE' ? undefined : 'inactivo'}>
                          <td>
                            <Link href={`/polizas/${p.id}`}>{p.numero}</Link>
                            <div className="tenue">{p.producto} · {fecha(p.fechaEmision)}</div>
                          </td>
                          <td>
                            <span className={`etiqueta estado-poliza-${p.estado}`}>{ESTADOS_POLIZA[p.estado as keyof typeof ESTADOS_POLIZA] ?? p.estado}</span>
                          </td>
                          <td className="num">
                            {dineroExacto(p.prima, ctx.empresa.moneda)}
                            <div className="tenue">{p.frecuencia}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
              <p>
                <Link href={`/polizas/nueva?contacto=${c.id}`}>+ Registrar póliza</Link>
              </p>
            </>
          )}

          {documentos && (
            <>
              <h2>Cotizaciones y cobros</h2>
              {documentos.length > 0 && (
                <ul className="lista-simple">
                  {documentos.map((d) => (
                    <li key={d.id}>
                      <Link href={`/cobros/${d.id}`}>{d.numeroVisible}</Link> {d.titulo && <span>· {d.titulo} </span>}
                      <span className={`estado-doc ${d.estado}`}>{nombreEstado(d.estado)}</span>{' '}
                      <span className="tenue">{dineroExacto(d.total, d.moneda)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="fila-acciones">
                <Link href={`/cobros/nuevo?tipo=COTIZACION&contacto=${c.id}`}>+ Cotización</Link>
                <Link href={`/cobros/nuevo?tipo=COBRO&contacto=${c.id}`}>+ Cobro</Link>
                <Link href={`/cobros/recurrentes/nuevo?contacto=${c.id}`}>+ Cobro recurrente</Link>
              </p>
              {recurrentes.length > 0 && (
                <ul className="lista-simple">
                  {recurrentes.map((r) => (
                    <li key={r.id}>
                      <Link href={`/cobros/recurrentes/${r.id}`}>{r.titulo}</Link> · {dineroExacto(r.total, r.moneda)}{' '}
                      <span className="tenue">
                        {r.cuando.toLowerCase()}
                        {r.estado === 'PAUSADO' ? ' · en pausa' : ''}
                        {r.tarjeta ? ` · ${r.tarjeta}` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}

          {contratos && (
            <>
              <h2>Contratos</h2>
              {contratos.length > 0 && (
                <ul className="lista-simple">
                  {contratos.map((k) => (
                    <li key={k.id}>
                      <Link href={`/contratos/${k.id}`}>{k.numeroVisible}</Link> · {k.titulo} <span className={`estado-doc ${k.estado}`}>{nombreEstadoContrato(k.estado)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="fila-acciones">
                <Link href={`/contratos/nuevo?contacto=${c.id}`}>+ Contrato</Link>
              </p>
            </>
          )}

          <h2>Reseñas</h2>
          {resenas.length > 0 && (
            <ul className="lista-simple">
              {resenas.map((r) => (
                <li key={r.id}>
                  {r.estrellas ? <strong>{'★'.repeat(r.estrellas)}</strong> : <span className="tenue">Sin respuesta</span>}{' '}
                  <span className="tenue">pedida el {fechaEn(r.creadoEn, ctx.empresa.zonaHoraria)}</span>
                  {r.comentario && <div className="tenue">«{r.comentario}»</div>}
                </li>
              ))}
            </ul>
          )}
          <p className="fila-acciones">
            <Link href={`/resenas/pedir?contacto=${c.id}`}>+ Pedir reseña</Link>
          </p>

          <h2>Conversaciones</h2>
          {(c.bajaCorreoEn || c.bajaWhatsappEn) && (
            <div className="bajas-contacto">
              {c.bajaCorreoEn && (
                <span>
                  No recibe campañas por correo (desde {fecha(c.bajaCorreoEn)}).
                  {puede(ctx, 'CAMPANAS') && (
                    <form action={volverARecibir.bind(null, c.id, 'CORREO')}>
                      {' '}
                      <button type="submit" className="enlace">Volver a enviarle</button>
                    </form>
                  )}
                </span>
              )}
              {c.bajaWhatsappEn && (
                <span>
                  No recibe campañas por WhatsApp (desde {fecha(c.bajaWhatsappEn)}).
                  {puede(ctx, 'CAMPANAS') && (
                    <form action={volverARecibir.bind(null, c.id, 'WHATSAPP')}>
                      {' '}
                      <button type="submit" className="enlace">Volver a enviarle</button>
                    </form>
                  )}
                </span>
              )}
            </div>
          )}
          {conversaciones.length > 0 && (
            <ul className="conversaciones-contacto">
              {conversaciones.map((v) => (
                <li key={v.id}>
                  <IconoCanal tipo={v.tipo} />
                  <Link href={`/conversaciones/${v.id}`}>{v.canal}</Link>
                  <span className="tenue">
                    {v.mensajes} mensaje{v.mensajes === 1 ? '' : 's'} · {haceCuanto(v.ultimoMensajeEn, new Date(), ctx.empresa.zonaHoraria)}
                    {v.cerrada ? ' · cerrada' : ''}
                  </span>
                  {v.noLeida && <span className="etiqueta ABIERTA">Sin leer</span>}
                </li>
              ))}
            </ul>
          )}
          {canales.length > 0 ? (
            <NuevaConversacion canales={canales} accion={iniciar.bind(null, c.id)} />
          ) : (
            <p className="tenue">
              No hay canales de mensajería activos.
              {puede(ctx, 'CONFIGURAR') && (
                <>
                  {' '}
                  <Link href="/configuracion/canales">Configura WhatsApp o correo</Link>.
                </>
              )}
            </p>
          )}

          <h2>Citas</h2>
          {proximas.length > 0 && <ListaCitas citas={proximas} zona={ctx.empresa.zonaHoraria} verContacto={false} verResponsable conFecha />}
          <AgendarCita
            contactoId={c.id}
            responsables={responsables}
            miMembresia={ctx.membresiaId}
            tituloSugerido={`Reunión con ${c.nombres}`}
          />
          {pasadas.length > 0 && (
            <details className="agregar">
              <summary>Citas anteriores ({pasadas.length})</summary>
              <ListaCitas citas={pasadas} zona={ctx.empresa.zonaHoraria} verContacto={false} verResponsable conFecha />
            </details>
          )}

          <h2>Actividad</h2>
          <NuevaActividad
            contactoId={c.id}
            oportunidades={oportunidades.filter((o) => o.estado === 'ABIERTA').map((o) => ({ id: o.id, titulo: o.titulo }))}
            responsables={responsables}
            miMembresia={ctx.membresiaId}
          />
          <Historial actividades={actividades} zona={ctx.empresa.zonaHoraria} />
        </section>
      </div>
    </>
  );
}
