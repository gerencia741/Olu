import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirModulo, puede } from '@/lib/contexto.ts';
import { cargarPoliza } from '@/lib/datos/polizas.ts';
import { dineroExacto, fecha, porcentaje } from '@/lib/formato.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { ESTADOS_POLIZA, MODALIDADES, VERIFICACIONES, type Verificacion } from '@/modulos/seguros/reglas.ts';
import { darDeBaja, eliminar, eliminarCobro, reactivar, registrarCobro } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function FichaPoliza({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirModulo('SEGUROS');
  const p = await cargarPoliza(ctx, id);
  if (!p) notFound();
  const m = ctx.empresa.moneda;
  const c = p.comision;

  return (
    <>
      <p className="miga">
        <Link href="/polizas">← Pólizas</Link>
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>
            Póliza {p.numero}{' '}
            <span className={`etiqueta estado-poliza-${p.estado}`}>{ESTADOS_POLIZA[p.estado as keyof typeof ESTADOS_POLIZA] ?? p.estado}</span>
          </h1>
          <p className="subtitulo">
            <Link href={`/contactos/${p.cliente.id}`}>{p.cliente.nombre}</Link> · {p.producto.nombre}
            {p.asesor && <> · Asesor: {p.asesor}</>}
          </p>
        </div>
        {p.documento && (
          <a className="boton secundario" href={`/api/polizas/${p.id}/pdf`} target="_blank" rel="noopener">
            Ver PDF
          </a>
        )}
      </div>

      {p.verificacion !== 'VERIFICADA' && (
        <div className={p.verificacion === 'CON_DIFERENCIAS' ? 'diferencias-pdf' : 'aviso-suave'}>
          <strong>{VERIFICACIONES[p.verificacion as Verificacion]}</strong>
          {p.verificacion === 'SIN_PDF' && <span> · Se registró sin adjuntar el PDF de emisión.</span>}
          {p.verificacion === 'ILEGIBLE' && <span> · Se adjuntó el PDF pero no se pudo leer para comparar.</span>}
          {p.diferencias.length > 0 && (
            <table>
              <thead>
                <tr>
                  <th>Dato</th>
                  <th>Se registró</th>
                  <th>Decía el PDF</th>
                </tr>
              </thead>
              <tbody>
                {p.diferencias.map((d) => (
                  <tr key={d.campo}>
                    <td>{d.campo}</td>
                    <td>{d.enFormulario}</td>
                    <td>{d.enPdf}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      <div className="dos-columnas">
        <section>
          <h2>Datos</h2>
          <dl className="datos panel">
            <dt>Producto</dt>
            <dd>
              {p.producto.nombre}
              <div className="tenue">
                {MODALIDADES[p.modalidad as keyof typeof MODALIDADES] ?? p.modalidad}
                {p.plazoAnios ? ` · ${p.plazoAnios} años` : ''}
              </div>
            </dd>
            <dt>{p.modalidad === 'APORTE_UNICO' ? 'Aporte' : 'Prima'}</dt>
            <dd>
              {dineroExacto(p.prima, m)} · {p.frecuencia}
            </dd>
            <dt>Emisión</dt>
            <dd>{fecha(p.fechaEmision)}</dd>
            {p.fechaBaja && (
              <>
                <dt>{p.estado === 'ANULADA' ? 'Anulada' : 'Caída'} el</dt>
                <dd>
                  {fecha(p.fechaBaja)}
                  {p.motivoBaja && <div className="tenue">{p.motivoBaja}</div>}
                </dd>
              </>
            )}
            {p.oportunidad && (
              <>
                <dt>Oportunidad</dt>
                <dd>
                  <Link href={`/oportunidades/${p.oportunidad.id}`}>{p.oportunidad.titulo}</Link>
                </dd>
              </>
            )}
            {p.documento && (
              <>
                <dt>PDF</dt>
                <dd>
                  {p.documento.nombre} <span className="tenue">({Math.ceil(p.documento.tamano / 1024)} KB)</span>
                </dd>
              </>
            )}
            {p.observaciones && (
              <>
                <dt>Observaciones</dt>
                <dd className="texto-largo">{p.observaciones}</dd>
              </>
            )}
          </dl>

          {p.estado === 'VIGENTE' ? (
            <details className="panel plegable">
              <summary>Dar de baja</summary>
              <p className="tenue">
                La póliza se conserva con su historial. Una caída guarda la comisión ganada hasta la fecha de baja; una
                anulada no deja comisión.
              </p>
              <Formulario accion={darDeBaja.bind(null, p.id)} boton="Dar de baja">
                <div className="pareja">
                  <div className="campo">
                    <label htmlFor="estado">Qué pasó</label>
                    <select id="estado" name="estado" defaultValue="CAIDA">
                      <option value="CAIDA">Se cayó: el cliente dejó de pagar</option>
                      <option value="ANULADA">Se anuló: nunca debió contar</option>
                    </select>
                  </div>
                  <div className="campo">
                    <label htmlFor="fechaBaja">Desde</label>
                    <input id="fechaBaja" name="fechaBaja" type="date" required min={p.fechaEmision} max={p.hoy} defaultValue={p.hoy} />
                  </div>
                </div>
                <div className="campo">
                  <label htmlFor="motivo">Motivo</label>
                  <input id="motivo" name="motivo" maxLength={500} />
                </div>
              </Formulario>
            </details>
          ) : (
            <Formulario accion={reactivar.bind(null, p.id)} boton="Volver a vigente" className="formulario en-linea">
              <span className="tenue">¿Se dio de baja por error?</span>
            </Formulario>
          )}

          {puede(ctx, 'ELIMINAR') && (
            <details className="plegable">
              <summary className="tenue">Eliminar definitivamente</summary>
              <Formulario accion={eliminar.bind(null, p.id)} boton="Eliminar póliza" className="formulario peligro-form">
                <p className="tenue">Se borran la póliza, su PDF y sus depósitos. Para una póliza que se cayó, mejor dala de baja.</p>
              </Formulario>
            </details>
          )}
        </section>

        {c && (
          <section>
            <h2>Comisión</h2>
            <div className="tarjetas compactas">
              <div className="tarjeta">
                <div className="rotulo">Esperada</div>
                <div className="valor">{dineroExacto(c.esperada, m)}</div>
                <div className="nota">Proyectada {dineroExacto(c.proyectada, m)}</div>
              </div>
              <div className="tarjeta">
                <div className="rotulo">Ganada a hoy</div>
                <div className="valor">{dineroExacto(c.devengada, m)}</div>
                <div className="nota">Según los aportes que ya tocaban</div>
              </div>
              <div className="tarjeta destacada">
                <div className="rotulo">Por cobrar</div>
                <div className="valor">{dineroExacto(c.porCobrar, m)}</div>
                <div className="nota">
                  {c.devengadaPorCobrar > 0 ? `${dineroExacto(c.devengadaPorCobrar, m)} ya exigible` : 'Nada exigible hoy'}
                </div>
              </div>
            </div>

            <div className="panel">
              <table>
                <thead>
                  <tr>
                    <th>Año</th>
                    <th className="num">Aporte del año</th>
                    <th className="num">Factor</th>
                    <th className="num">Comisión</th>
                  </tr>
                </thead>
                <tbody>
                  {c.desglose.map((f) => (
                    <tr key={f.anio}>
                      <td>{f.anio}</td>
                      <td className="num">{dineroExacto(f.aporteDelAnio, m)}</td>
                      <td className="num">{porcentaje(f.factor)}</td>
                      <td className="num">{dineroExacto(f.comision, m)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="tenue">
                Inversión del período comisionable: {dineroExacto(c.inversion, m)}. Tabla con que se emitió: {c.factores} %.
              </p>
            </div>

            <h3>Depósitos de la aseguradora</h3>
            <div className="panel">
              {c.cobros.length === 0 ? (
                <p className="vacio">Todavía no se registra ningún depósito.</p>
              ) : (
                <table>
                  <thead>
                    <tr>
                      <th>Fecha</th>
                      <th className="num">Monto</th>
                      <th>Nota</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {c.cobros.map((x) => (
                      <tr key={x.id}>
                        <td>{fecha(x.fecha)}</td>
                        <td className="num">{dineroExacto(x.monto, m)}</td>
                        <td>
                          {x.nota}
                          {x.por && <div className="tenue">Registró {x.por}</div>}
                        </td>
                        <td>
                          <form action={eliminarCobro.bind(null, p.id, x.id)}>
                            <button type="submit" className="enlace" aria-label={`Quitar depósito del ${x.fecha}`}>
                              Quitar
                            </button>
                          </form>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th className="num">{dineroExacto(c.cobrada, m)}</th>
                      <th colSpan={2} />
                    </tr>
                  </tfoot>
                </table>
              )}
            </div>
            <Formulario accion={registrarCobro.bind(null, p.id)} boton="Registrar depósito" limpiarAlGuardar>
              <div className="pareja">
                <div className="campo">
                  <label htmlFor="fecha">Fecha</label>
                  <input id="fecha" name="fecha" type="date" required max={p.hoy} defaultValue={p.hoy} />
                </div>
                <div className="campo">
                  <label htmlFor="monto">Monto ({m})</label>
                  <input id="monto" name="monto" type="number" step="0.01" min="0.01" required />
                </div>
              </div>
              <div>
                <div className="campo">
                  <label htmlFor="nota">Nota</label>
                  <input id="nota" name="nota" maxLength={300} placeholder="Estado de cuenta, mes…" />
                </div>
              </div>
            </Formulario>
          </section>
        )}
      </div>
    </>
  );
}
