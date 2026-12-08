import { exigirAdmin } from '@/lib/permisos.ts';
import { cargarPanel } from '@/lib/consultas.ts';
import { dinero, fecha } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaCartera() {
  const sesion = await exigirAdmin();
  const { totales, polizas, porAsesor, porProducto } = await cargarPanel(sesion);

  // exigirAdmin garantiza que vienen, pero no lo damos por hecho al leerlos.
  const c = totales.comisiones;
  if (!c) return null;

  return (
    <>
      <h1>Cartera por cobrar</h1>
      <p className="subtitulo">
        Comisión que Investors le debe a Financial Freedom, al {fecha(totales.fechaCorte)}.
      </p>

      <div className="tarjetas">
        <div className="tarjeta destacada">
          <div className="rotulo">Cartera total por cobrar</div>
          <div className="valor">{dinero(c.porCobrar)}</div>
          <div className="nota">De {totales.polizasVigentes} pólizas vigentes</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Ya exigible</div>
          <div className="valor">{dinero(c.devengadaPorCobrar)}</div>
          <div className="nota">Devengado y sin depositar</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Comisión esperada</div>
          <div className="valor">{dinero(c.esperada)}</div>
          <div className="nota">Total del período comisionable</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Ya depositado</div>
          <div className="valor">{dinero(c.cobrada)}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Inversión de clientes</div>
          <div className="valor">{dinero(totales.inversionPeriodoComisionable)}</div>
          <div className="nota">Aportes del período comisionable</div>
        </div>
      </div>

      {totales.polizasCaidas + totales.polizasAnuladas > 0 && (
        <p className="aviso" style={{ marginTop: 16 }}>
          Hay {totales.polizasCaidas} póliza(s) caída(s) y {totales.polizasAnuladas} anulada(s). No
          suman cartera futura; las caídas solo conservan lo que el cliente alcanzó a aportar.
        </p>
      )}

      <h2>Por asesor</h2>
      <div className="panel">
        {porAsesor.length === 0 ? (
          <p className="vacio">Todavía no hay producción cargada.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Asesor</th>
                <th className="num">Pólizas</th>
                <th className="num">Inversión 5 años</th>
                <th className="num">Comisión esperada</th>
                <th className="num">Depositado</th>
                <th className="num">Por cobrar</th>
              </tr>
            </thead>
            <tbody>
              {porAsesor.map((a) => (
                <tr key={a.clave}>
                  <td>{a.etiqueta}</td>
                  <td className="num">{a.polizas}</td>
                  <td className="num">{dinero(a.inversionPeriodoComisionable)}</td>
                  <td className="num">{dinero(a.comisionEsperada)}</td>
                  <td className="num">{dinero(a.comisionCobrada)}</td>
                  <td className="num">{dinero(a.porCobrar)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td>Total</td>
                <td className="num">{polizas.length}</td>
                <td className="num">{dinero(totales.inversionPeriodoComisionable)}</td>
                <td className="num">{dinero(c.esperada)}</td>
                <td className="num">{dinero(c.cobrada)}</td>
                <td className="num">{dinero(c.porCobrar)}</td>
              </tr>
            </tfoot>
          </table>
        )}
      </div>

      <h2>Por producto</h2>
      <div className="panel">
        {porProducto.length === 0 ? (
          <p className="vacio">Todavía no hay producción cargada.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Producto</th>
                <th className="num">Pólizas</th>
                <th className="num">Inversión 5 años</th>
                <th className="num">Comisión esperada</th>
                <th className="num">Por cobrar</th>
              </tr>
            </thead>
            <tbody>
              {porProducto.map((p) => (
                <tr key={p.clave}>
                  <td>{p.etiqueta}</td>
                  <td className="num">{p.polizas}</td>
                  <td className="num">{dinero(p.inversionPeriodoComisionable)}</td>
                  <td className="num">{dinero(p.comisionEsperada)}</td>
                  <td className="num">{dinero(p.porCobrar)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
