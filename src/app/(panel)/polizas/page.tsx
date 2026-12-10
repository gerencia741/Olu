import Link from 'next/link';
import { exigirModulo } from '@/lib/contexto.ts';
import { listarPolizas } from '@/lib/datos/polizas.ts';
import { dineroExacto, fecha } from '@/lib/formato.ts';
import { ESTADOS_POLIZA, VERIFICACIONES, type Verificacion } from '@/modulos/seguros/reglas.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaPolizas({ searchParams }: { searchParams: Promise<{ q?: string; estado?: string }> }) {
  const { q = '', estado = '' } = await searchParams;
  const ctx = await exigirModulo('SEGUROS');
  const { polizas, total, verComision } = await listarPolizas(ctx, { q, estado });
  const m = ctx.empresa.moneda;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Pólizas</h1>
          <p className="subtitulo">
            {total} póliza{total === 1 ? '' : 's'} {ctx.rol.alcance === 'TODO' ? 'de la empresa' : ctx.rol.alcance === 'EQUIPO' ? 'tuyas y de tu equipo' : total === 1 ? 'tuya' : 'tuyas'}.
          </p>
        </div>
        <Link href="/polizas/nueva" className="boton">
          Registrar póliza
        </Link>
      </div>

      <form className="busqueda" role="search">
        <input name="q" defaultValue={q} placeholder="Número, cliente o producto" />
        <select name="estado" defaultValue={estado} aria-label="Estado">
          <option value="">Todos los estados</option>
          {Object.entries(ESTADOS_POLIZA).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <button type="submit" className="secundario">Buscar</button>
      </form>

      <div className="panel">
        {polizas.length === 0 ? (
          <p className="vacio">{q || estado ? 'Ninguna póliza coincide.' : 'Todavía no hay pólizas registradas.'}</p>
        ) : (
          <div className="tabla-desplazable">
            <table className="tabla-polizas">
              <thead>
                <tr>
                  <th>Póliza</th>
                  <th>Cliente</th>
                  <th>Asesor</th>
                  <th className="num">Prima</th>
                  <th>Emisión</th>
                  <th>Estado</th>
                  {verComision && (
                    <>
                      <th className="num">Comisión esperada</th>
                      <th className="num">Por cobrar</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {polizas.map((p) => (
                  <tr key={p.id} className={p.estado === 'VIGENTE' ? undefined : 'inactivo'}>
                    <td>
                      <Link href={`/polizas/${p.id}`}>
                        <strong>{p.numero}</strong>
                      </Link>
                      <div className="tenue">{p.producto}</div>
                    </td>
                    <td>
                      <Link href={`/contactos/${p.cliente.id}`}>{p.cliente.nombre}</Link>
                    </td>
                    <td>{p.asesor ?? '—'}</td>
                    <td className="num">
                      {dineroExacto(p.prima, m)}
                      <div className="tenue">{p.frecuencia}</div>
                    </td>
                    <td>{fecha(p.fechaEmision)}</td>
                    <td>
                      <span className={`etiqueta estado-poliza-${p.estado}`}>{ESTADOS_POLIZA[p.estado as keyof typeof ESTADOS_POLIZA] ?? p.estado}</span>
                      {p.verificacion !== 'VERIFICADA' && (
                        <div className={`tenue ${p.verificacion === 'CON_DIFERENCIAS' ? 'texto-alerta' : ''}`}>
                          {VERIFICACIONES[p.verificacion as Verificacion]}
                        </div>
                      )}
                    </td>
                    {p.comision && (
                      <>
                        <td className="num">{dineroExacto(p.comision.esperada, m)}</td>
                        <td className="num">{p.comision.porCobrar > 0 ? dineroExacto(p.comision.porCobrar, m) : '—'}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
