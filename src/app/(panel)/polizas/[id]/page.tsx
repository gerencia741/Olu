import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirSesion } from '@/lib/permisos.ts';
import { cargarPoliza, hoy } from '@/lib/consultas.ts';
import { dinero, fecha, porcentaje, ETIQUETA_ESTADO, ETIQUETA_FRECUENCIA } from '@/lib/formato.ts';
import { darDeBaja, eliminarCobro, eliminarPoliza, reactivar, registrarCobro } from '../acciones.ts';

export const dynamic = 'force-dynamic';

function Dato({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>{rotulo}</div>
      <div style={{ fontWeight: 600 }}>{children}</div>
    </div>
  );
}

export default async function DetallePoliza({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sesion = await exigirSesion();

  // cargarPoliza ya filtra por el alcance del rol y ya quita las comisiones
  // a quien no debe verlas: si no aparece, no le toca.
  const p = await cargarPoliza(sesion, id);
  if (!p) notFound();

  const c = p.comision;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>
            {p.numeroPoliza}{' '}
            <span className={`etiqueta ${p.estado}`} style={{ fontSize: 13, verticalAlign: 6 }}>
              {ETIQUETA_ESTADO[p.estado]}
            </span>
          </h1>
          <p className="subtitulo">
            {p.clienteNombre} · {p.clienteDocumento}
            {sesion.rol !== 'ASESOR' && ` · Asesor: ${p.asesorNombre}`}
          </p>
        </div>
        <Link href="/polizas" className="boton secundario">
          Volver
        </Link>
      </div>

      <div className="panel" style={{ padding: 20 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 18,
          }}
        >
          <Dato rotulo="Producto">{p.productoNombre}</Dato>
          <Dato rotulo={p.aporteUnico ? 'Aporte único' : 'Prima'}>
            {dinero(p.prima)}
            {!p.aporteUnico && ` · ${ETIQUETA_FRECUENCIA[p.frecuencia]}`}
          </Dato>
          <Dato rotulo="Aporte anualizado">{dinero(p.aporteAnualizado)}</Dato>
          <Dato rotulo="Emisión">{fecha(p.fechaEmision)}</Dato>
          <Dato rotulo="Inversión período comisionable">
            {dinero(p.inversionPeriodoComisionable)}
          </Dato>
          {p.fechaBaja && <Dato rotulo="Fecha de baja">{fecha(p.fechaBaja)}</Dato>}
        </div>

        {p.motivoBaja && (
          <p className="aviso" style={{ marginTop: 16 }}>
            Motivo de la baja: {p.motivoBaja}
          </p>
        )}
        {p.observaciones && (
          <p style={{ marginTop: 16, color: 'var(--texto-suave)' }}>{p.observaciones}</p>
        )}

        {p.tienePdf && (
          <p style={{ marginTop: 16, marginBottom: 0 }}>
            <a href={`/api/poliza/${p.id}/pdf`} target="_blank" rel="noreferrer">
              Ver PDF de la emisión
            </a>
          </p>
        )}
      </div>

      {c && (
        <>
          <h2>Comisión de Investors</h2>
          <div className="tarjetas" style={{ marginBottom: 14 }}>
            <div className="tarjeta">
              <div className="rotulo">Esperada</div>
              <div className="valor">{dinero(c.esperada)}</div>
              {p.estado === 'CAIDA' && (
                <div className="nota">
                  Congelada por la baja. Proyectada era {dinero(c.proyectada)}
                </div>
              )}
            </div>
            <div className="tarjeta">
              <div className="rotulo">Devengada</div>
              <div className="valor">{dinero(c.devengada)}</div>
              <div className="nota">Ganada al {fecha(hoy())}</div>
            </div>
            <div className="tarjeta">
              <div className="rotulo">Depositada</div>
              <div className="valor">{dinero(c.cobrada)}</div>
            </div>
            <div className="tarjeta destacada">
              <div className="rotulo">Por cobrar</div>
              <div className="valor">{dinero(c.porCobrar)}</div>
              <div className="nota">{dinero(c.devengadaPorCobrar)} ya exigible</div>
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
                {c.desglose.map((d) => (
                  <tr key={d.anio}>
                    <td>Año {d.anio}</td>
                    <td className="num">{dinero(d.aporteDelAnio)}</td>
                    <td className="num">{porcentaje(d.factor)}</td>
                    <td className="num">{dinero(d.comision)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>Comisión proyectada</td>
                  <td className="num">{dinero(c.proyectada)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          <h2>Depósitos recibidos</h2>
          <div className="panel">
            {c.cobros.length === 0 ? (
              <p className="vacio">Investors todavía no ha depositado nada por esta póliza.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>Referencia</th>
                    <th className="num">Monto</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {c.cobros.map((co) => (
                    <tr key={co.id}>
                      <td>{fecha(co.fecha)}</td>
                      <td>{co.referencia ?? '—'}</td>
                      <td className="num">{dinero(co.monto)}</td>
                      <td className="num">
                        <form action={eliminarCobro}>
                          <input type="hidden" name="cobroId" value={co.id} />
                          <button
                            type="submit"
                            className="peligro"
                            style={{ padding: '4px 10px', fontSize: 13 }}
                          >
                            Quitar
                          </button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <form action={registrarCobro} className="formulario" style={{ marginTop: 14 }}>
            <input type="hidden" name="polizaId" value={p.id} />
            <div className="pareja">
              <div className="campo">
                <label htmlFor="fechaCobro">Fecha del depósito</label>
                <input id="fechaCobro" name="fecha" type="date" defaultValue={hoy()} required />
              </div>
              <div className="campo">
                <label htmlFor="montoCobro">Monto</label>
                <input id="montoCobro" name="monto" type="number" step="0.01" min="0.01" required />
              </div>
            </div>
            <div className="campo">
              <label htmlFor="referencia">Referencia</label>
              <input id="referencia" name="referencia" placeholder="Nº de transferencia o reporte" />
            </div>
            <div>
              <button type="submit">Registrar depósito</button>
            </div>
          </form>
        </>
      )}

      <h2>Estado de la póliza</h2>
      <div className="panel" style={{ padding: 20 }}>
        {p.estado === 'VIGENTE' ? (
          <form action={darDeBaja} className="formulario">
            <input type="hidden" name="polizaId" value={p.id} />
            <p className="subtitulo" style={{ margin: 0 }}>
              Dar de baja no borra la póliza: conserva lo que el cliente alcanzó a aportar y
              recalcula la cartera.
            </p>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="estadoBaja">Qué pasó</label>
                <select id="estadoBaja" name="estado" defaultValue="CAIDA">
                  <option value="CAIDA">Se cayó (dejó de pagar)</option>
                  <option value="ANULADA">Se anuló (nunca generó comisión)</option>
                </select>
              </div>
              <div className="campo">
                <label htmlFor="fechaBaja">Fecha</label>
                <input id="fechaBaja" name="fechaBaja" type="date" defaultValue={hoy()} required />
              </div>
            </div>
            <div className="campo">
              <label htmlFor="motivo">Motivo</label>
              <input id="motivo" name="motivo" placeholder="Opcional" />
            </div>
            <div>
              <button type="submit" className="peligro">
                Dar de baja
              </button>
            </div>
          </form>
        ) : (
          <form action={reactivar} className="fila-acciones">
            <input type="hidden" name="polizaId" value={p.id} />
            <span>
              Póliza {ETIQUETA_ESTADO[p.estado].toLowerCase()}
              {p.fechaBaja ? ` el ${fecha(p.fechaBaja)}` : ''}.
            </span>
            <button type="submit" className="secundario">
              Reactivar
            </button>
          </form>
        )}

        {sesion.rol === 'ADMIN' && (
          <details style={{ marginTop: 20 }}>
            <summary style={{ cursor: 'pointer', color: 'var(--alerta)' }}>
              Eliminar definitivamente
            </summary>
            <p className="subtitulo" style={{ marginTop: 10 }}>
              Borra la póliza y sus depósitos sin dejar historial. Úsalo solo si se cargó por error;
              para un negocio que se cae, dale de baja.
            </p>
            <form action={eliminarPoliza}>
              <input type="hidden" name="polizaId" value={p.id} />
              <button type="submit" className="peligro">
                Eliminar {p.numeroPoliza}
              </button>
            </form>
          </details>
        )}
      </div>
    </>
  );
}
