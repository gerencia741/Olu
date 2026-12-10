import Link from 'next/link';
import { redirect } from 'next/navigation';
import { exigirModulo } from '@/lib/contexto.ts';
import { cartera } from '@/lib/datos/polizas.ts';
import { dineroExacto, fecha } from '@/lib/formato.ts';
import { ESTADOS_POLIZA } from '@/modulos/seguros/reglas.ts';

export const dynamic = 'force-dynamic';

export default async function Cartera() {
  const ctx = await exigirModulo('SEGUROS');
  const c = await cartera(ctx);
  if (!c) redirect('/polizas');
  const m = ctx.empresa.moneda;

  const Agrupado = ({ titulo, filas }: { titulo: string; filas: typeof c.porAsesor }) => (
    <section>
      <h2>{titulo}</h2>
      <div className="panel tabla-desplazable">
        <table>
          <thead>
            <tr>
              <th>{titulo.replace('Por ', '').replace(/^./, (x) => x.toUpperCase())}</th>
              <th className="num">Pólizas</th>
              <th className="num">Esperada</th>
              <th className="num">Ganada</th>
              <th className="num">Cobrada</th>
              <th className="num">Por cobrar</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((a) => (
              <tr key={a.clave}>
                <td>{a.nombre}</td>
                <td className="num">{a.polizas}</td>
                <td className="num">{dineroExacto(a.comisionEsperada, m)}</td>
                <td className="num">{dineroExacto(a.comisionDevengada, m)}</td>
                <td className="num">{dineroExacto(a.comisionCobrada, m)}</td>
                <td className="num">
                  <strong>{dineroExacto(a.porCobrar, m)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <>
      <h1>Comisiones y cartera</h1>
      <p className="subtitulo">
        Al {fecha(c.fechaCorte)}. Se proyecta que cada cliente vigente cumpla sus aportes; las pólizas caídas solo cuentan
        lo que ganaron hasta su baja.
      </p>

      <div className="tarjetas">
        <div className="tarjeta">
          <div className="rotulo">Pólizas vigentes</div>
          <div className="valor">{c.polizasVigentes}</div>
          <div className="nota">
            {c.polizasCaidas} caída(s) · {c.polizasAnuladas} anulada(s)
          </div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Comisión esperada</div>
          <div className="valor">{dineroExacto(c.comisionEsperada, m)}</div>
          <div className="nota">Sobre {dineroExacto(c.inversionPeriodoComisionable, m)} de inversión comisionable</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Cobrado</div>
          <div className="valor">{dineroExacto(c.comisionCobrada, m)}</div>
          <div className="nota">Depósitos registrados</div>
        </div>
        <div className="tarjeta destacada">
          <div className="rotulo">Cartera por cobrar</div>
          <div className="valor">{dineroExacto(c.carteraPorCobrar, m)}</div>
          <div className="nota">{dineroExacto(c.devengadaPorCobrar, m)} ya ganado y pendiente de depósito</div>
        </div>
      </div>

      <section>
        <h2>Pendiente por póliza</h2>
        <div className="panel tabla-desplazable">
          {c.lineas.length === 0 ? (
            <p className="vacio">Nada pendiente: todo lo ganado está depositado.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Póliza</th>
                  <th>Asesor</th>
                  <th className="num">Ganada</th>
                  <th className="num">Cobrada</th>
                  <th className="num">Exigible hoy</th>
                  <th className="num">Por cobrar total</th>
                </tr>
              </thead>
              <tbody>
                {c.lineas.map((l) => (
                  <tr key={l.id}>
                    <td>
                      <Link href={`/polizas/${l.id}`}>
                        <strong>{l.numero}</strong>
                      </Link>
                      <div className="tenue">
                        {l.cliente}
                        {l.estado !== 'VIGENTE' && ` · ${ESTADOS_POLIZA[l.estado]}`}
                      </div>
                    </td>
                    <td>{l.asesor ?? '—'}</td>
                    <td className="num">{dineroExacto(l.devengada, m)}</td>
                    <td className="num">{dineroExacto(l.cobrada, m)}</td>
                    <td className="num">{l.devengadaPorCobrar > 0 ? <strong>{dineroExacto(l.devengadaPorCobrar, m)}</strong> : '—'}</td>
                    <td className="num">{dineroExacto(l.porCobrar, m)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {c.porAsesor.length > 0 && <Agrupado titulo="Por asesor" filas={c.porAsesor} />}
      {c.porProducto.length > 0 && <Agrupado titulo="Por producto" filas={c.porProducto} />}
    </>
  );
}
