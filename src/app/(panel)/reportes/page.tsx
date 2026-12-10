import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { reporte } from '@/lib/datos/reportes.ts';
import { leerPeriodo, PERIODOS, porcentaje, variacion } from '@/reportes/periodo.ts';
import { diaLocal, mostrarFechaHora } from '@/nucleo/fechas.ts';
import { dinero } from '@/lib/formato.ts';
import { nombreEstado } from '@/campanas/reglas.ts';

export const dynamic = 'force-dynamic';

type Q = { p?: string; desde?: string; hasta?: string };

function Cambio({ actual, anterior }: { actual: number; anterior: number }) {
  const v = variacion(actual, anterior);
  if (!v) return null;
  return <span className={`cambio ${v.texto === 'igual' ? '' : v.sube ? 'sube' : 'baja'}`}>{v.texto}</span>;
}

function Pct({ parte, total }: { parte: number; total: number }) {
  const p = porcentaje(parte, total);
  return <>{p === null ? '—' : `${p} %`}</>;
}

function Grafico({ titulo, datos, formato }: { titulo: string; datos: { etiqueta: string; valor: number }[]; formato: (n: number) => string }) {
  const max = Math.max(1, ...datos.map((d) => d.valor));
  const total = datos.reduce((s, d) => s + d.valor, 0);
  // Con muchas columnas, solo algunas etiquetas para que se lean.
  const cada = Math.ceil(datos.length / 8);
  return (
    <figure className="grafico">
      <figcaption>
        {titulo} <strong>{formato(total)}</strong>
      </figcaption>
      <div className="cols-grafico" role="img" aria-label={`${titulo}: ${datos.map((d) => `${d.etiqueta} ${formato(d.valor)}`).join(', ')}`}>
        {datos.map((d, i) => (
          <div key={d.etiqueta} className="col-grafico" title={`${d.etiqueta}: ${formato(d.valor)}`}>
            <div className="col-barra" style={{ height: `${(d.valor / max) * 100}%` }} />
            <span className="col-eje">{i % cada === 0 ? d.etiqueta : ''}</span>
          </div>
        ))}
      </div>
    </figure>
  );
}

export default async function Reportes({ searchParams }: { searchParams: Promise<Q> }) {
  const ctx = await exigirContexto();
  const q = await searchParams;
  const zona = ctx.empresa.zonaHoraria;
  const p = leerPeriodo(q, diaLocal(new Date(), zona), zona);
  const r = await reporte(ctx, p);
  const m = ctx.empresa.moneda;
  const a = r.actual;
  const b = r.previo;
  const cerradas = a.ganadas.cantidad + a.perdidas;
  const alcance =
    ctx.rol.alcance === 'TODO' ? 'de toda la empresa' : ctx.rol.alcance === 'EQUIPO' ? 'tuyos y de tu equipo' : 'tuyos';
  const exportar = new URLSearchParams({ p: p.clave, ...(p.clave === 'RANGO' ? { desde: p.desdeDia, hasta: p.hastaDia } : {}) });

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Reportes</h1>
          <p className="subtitulo">
            {p.etiqueta} ({mostrarFechaHora(p.desde, zona, false)} – {mostrarFechaHora(new Date(p.hasta.getTime() - 1), zona, false)}) · números{' '}
            {alcance}. «Antes» es del {mostrarFechaHora(r.anterior.desde, zona, false)} al{' '}
            {mostrarFechaHora(new Date(r.anterior.hasta.getTime() - 1), zona, false)}.
          </p>
        </div>
        <a href={`/api/reportes/exportar?${exportar}`} className="boton secundario">
          Descargar CSV
        </a>
      </div>

      <form className="filtro-periodo" method="get">
        <label>
          <span>Periodo</span>
          <select name="p" defaultValue={p.clave}>
            {Object.entries(PERIODOS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Desde</span>
          <input type="date" name="desde" defaultValue={p.desdeDia} />
        </label>
        <label>
          <span>Hasta</span>
          <input type="date" name="hasta" defaultValue={p.hastaDia} />
        </label>
        <button type="submit" className="secundario">
          Ver
        </button>
        <small className="nota">Las fechas cuentan solo con «Entre fechas».</small>
      </form>

      <div className="tarjetas">
        <div className="tarjeta">
          <div className="rotulo">Contactos nuevos</div>
          <div className="valor">{a.contactos}</div>
          <div className="nota">
            <Cambio actual={a.contactos} anterior={b.contactos} /> antes {b.contactos}
          </div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Oportunidades nuevas</div>
          <div className="valor">{a.creadas}</div>
          <div className="nota">
            <Cambio actual={a.creadas} anterior={b.creadas} /> antes {b.creadas}
          </div>
        </div>
        <div className="tarjeta destacada">
          <div className="rotulo">Ganado</div>
          <div className="valor">{dinero(a.ganadas.valor, m)}</div>
          <div className="nota">
            {a.ganadas.cantidad} cierre(s) · <Cambio actual={a.ganadas.valor} anterior={b.ganadas.valor} /> antes {dinero(b.ganadas.valor, m)}
          </div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Tasa de cierre</div>
          <div className="valor">
            <Pct parte={a.ganadas.cantidad} total={cerradas} />
          </div>
          <div className="nota">
            {a.ganadas.cantidad} ganadas de {cerradas} cerradas
          </div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Ciclo de venta</div>
          <div className="valor">{a.cicloDias === null ? '—' : `${a.cicloDias} d`}</div>
          <div className="nota">Promedio desde que se crea hasta que se gana</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Mensajes</div>
          <div className="valor">{a.mensajes.recibidos + a.mensajes.enviados}</div>
          <div className="nota">
            {a.mensajes.recibidos} recibidos · {a.mensajes.enviados} enviados
          </div>
        </div>
        {r.cobros && (
          <div className="tarjeta">
            <div className="rotulo">Cobrado</div>
            <div className="valor">{dinero(r.cobros.actual.monto, m)}</div>
            <div className="nota">
              {r.cobros.actual.cantidad} pago(s) · <Cambio actual={r.cobros.actual.monto} anterior={r.cobros.previo.monto} /> antes {dinero(r.cobros.previo.monto, m)}
            </div>
          </div>
        )}
      </div>

      <div className="graficos">
        <Grafico titulo="Contactos nuevos" datos={r.serie.map((s) => ({ etiqueta: s.etiqueta, valor: s.contactos }))} formato={(n) => String(n)} />
        <Grafico titulo="Ganado" datos={r.serie.map((s) => ({ etiqueta: s.etiqueta, valor: s.valorGanado }))} formato={(n) => dinero(n, m)} />
      </div>

      <section>
        <h2>De dónde llegan</h2>
        <div className="panel">
          {r.origenes.length === 0 ? (
            <p className="relleno nota">No llegaron contactos en este periodo.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Origen</th>
                  <th className="num">Contactos</th>
                  <th className="num">Ya compraron</th>
                  <th className="num">Conversión</th>
                  <th style={{ width: '30%' }} aria-hidden />
                </tr>
              </thead>
              <tbody>
                {r.origenes.map((o) => (
                  <tr key={o.origen}>
                    <td>{o.origen}</td>
                    <td className="num">{o.contactos}</td>
                    <td className="num">{o.clientes}</td>
                    <td className="num">
                      <Pct parte={o.clientes} total={o.contactos} />
                    </td>
                    <td>
                      <div className="barra-valor" style={{ width: `${(o.contactos / r.origenes[0].contactos) * 100}%` }} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <p className="nota">«Ya compraron»: de los contactos que llegaron en el periodo, cuántos tienen una oportunidad ganada (en cualquier fecha).</p>
      </section>

      <section>
        <h2>Ventas por embudo</h2>
        <div className="panel">
          {r.embudos.length === 0 ? (
            <p className="relleno nota">Sin movimiento en los embudos en este periodo.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Embudo</th>
                  <th className="num">Nuevas</th>
                  <th className="num">Ganadas</th>
                  <th className="num">Valor ganado</th>
                  <th className="num">Perdidas</th>
                  <th className="num">Tasa de cierre</th>
                  <th>Por qué se pierden</th>
                </tr>
              </thead>
              <tbody>
                {r.embudos.map((e) => (
                  <tr key={e.id}>
                    <td>{e.nombre}</td>
                    <td className="num">
                      {e.creadas}
                      {e.valorCreado > 0 && <div className="tenue">{dinero(e.valorCreado, m)}</div>}
                    </td>
                    <td className="num">{e.ganadas}</td>
                    <td className="num">{dinero(e.valorGanado, m)}</td>
                    <td className="num">{e.perdidas}</td>
                    <td className="num">
                      <Pct parte={e.ganadas} total={e.ganadas + e.perdidas} />
                    </td>
                    <td className="tenue">{e.motivos.map((x) => `${x.motivo} (${x.cantidad})`).join(' · ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      <section>
        <h2>Equipo</h2>
        <div className="panel tabla-desplazable">
          <table>
            <thead>
              <tr>
                <th>Persona</th>
                <th className="num">Contactos nuevos</th>
                <th className="num">Ganadas</th>
                <th className="num">Valor ganado</th>
                <th className="num">Perdidas</th>
                <th className="num">Tareas hechas</th>
                <th className="num">Llamadas y reuniones</th>
                <th className="num">Mensajes enviados</th>
              </tr>
            </thead>
            <tbody>
              {r.equipo.map((f) => (
                <tr key={f.id}>
                  <td>
                    {f.nombre}
                    {!f.activo && <span className="tenue"> · inactivo</span>}
                  </td>
                  <td className="num">{f.contactos}</td>
                  <td className="num">{f.ganadas}</td>
                  <td className="num">{dinero(f.valorGanado, m)}</td>
                  <td className="num">{f.perdidas}</td>
                  <td className="num">{f.tareas}</td>
                  <td className="num">{f.llamadas}</td>
                  <td className="num">{f.mensajes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="nota">Contactos y oportunidades cuentan para su responsable; tareas, para quien la tenía asignada; mensajes, para quien los escribió (los automáticos no cuentan).</p>
      </section>

      {r.canales.length > 0 && (
        <section>
          <h2>Mensajes por canal</h2>
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Canal</th>
                  <th className="num">Recibidos</th>
                  <th className="num">Enviados</th>
                  <th className="num">No salieron</th>
                </tr>
              </thead>
              <tbody>
                {r.canales.map((c) => (
                  <tr key={c.canal}>
                    <td>{c.canal}</td>
                    <td className="num">{c.recibidos}</td>
                    <td className="num">{c.enviados}</td>
                    <td className="num">{c.fallidos || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {r.campanas && (
        <section>
          <h2>Campañas</h2>
          <div className="panel tabla-desplazable">
            {r.campanas.length === 0 ? (
              <p className="relleno nota">No salieron campañas en este periodo.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Campaña</th>
                    <th className="num">Enviados</th>
                    <th className="num">Entregados</th>
                    <th className="num">Leídos</th>
                    <th className="num">Respondieron</th>
                    <th className="num">Bajas</th>
                    <th className="num">Fallaron</th>
                  </tr>
                </thead>
                <tbody>
                  {r.campanas.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/campanas/${c.id}`}>{c.nombre}</Link>
                        <div className="tenue">
                          {nombreEstado(c.estado)} · {c.iniciadaEn && mostrarFechaHora(c.iniciadaEn, zona, false)}
                        </div>
                      </td>
                      <td className="num">{c.enviados}</td>
                      <td className="num">{c.tipo === 'WHATSAPP' ? <>{c.entregados} <span className="tenue">(<Pct parte={c.entregados} total={c.enviados} />)</span></> : '—'}</td>
                      <td className="num">{c.tipo === 'WHATSAPP' ? <>{c.leidos} <span className="tenue">(<Pct parte={c.leidos} total={c.enviados} />)</span></> : '—'}</td>
                      <td className="num">
                        {c.respondieron} <span className="tenue">(<Pct parte={c.respondieron} total={c.enviados} />)</span>
                      </td>
                      <td className="num">{c.bajas}</td>
                      <td className="num">{c.fallidos || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <p className="nota">El correo no avisa si se entregó o se leyó; WhatsApp sí.</p>
        </section>
      )}

      {r.automatizaciones && (
        <section>
          <h2>Automatizaciones</h2>
          <div className="panel">
            {r.automatizaciones.length === 0 ? (
              <p className="relleno nota">Ninguna automatización empezó con alguien en este periodo.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Automatización</th>
                    <th className="num">Empezaron</th>
                    <th className="num">Terminaron</th>
                    <th className="num">En curso</th>
                    <th className="num">Se detuvieron</th>
                    <th className="num">Fallaron</th>
                  </tr>
                </thead>
                <tbody>
                  {r.automatizaciones.map((x) => (
                    <tr key={x.id}>
                      <td>
                        <Link href={`/automatizaciones/${x.id}`}>{x.nombre}</Link>
                        {!x.activa && <span className="tenue"> · pausada</span>}
                      </td>
                      <td className="num">{x.total}</td>
                      <td className="num">{x.terminadas}</td>
                      <td className="num">{x.enCurso}</td>
                      <td className="num">{x.detenidas}</td>
                      <td className="num">{x.fallidas ? <span className="alerta-texto">{x.fallidas}</span> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </section>
      )}
    </>
  );
}
