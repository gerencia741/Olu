import Link from 'next/link';
import { exigirSesion } from '@/lib/permisos.ts';
import { cargarPanel } from '@/lib/consultas.ts';
import { dinero, fecha, ETIQUETA_ESTADO, ETIQUETA_FRECUENCIA } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

const ESTADOS = ['TODAS', 'VIGENTE', 'CAIDA', 'ANULADA'] as const;

export default async function PaginaPolizas({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string }>;
}) {
  const sesion = await exigirSesion();
  const { estado: filtro = 'TODAS' } = await searchParams;
  const { polizas } = await cargarPanel(sesion);

  const lista = polizas.filter((p) => filtro === 'TODAS' || p.estado === filtro);
  const verComisiones = lista.some((p) => p.comision) || sesion.rol === 'ADMIN';

  const totalInversion = lista
    .filter((p) => p.estado === 'VIGENTE')
    .reduce((s, p) => s + p.inversionPeriodoComisionable, 0);
  const totalComision = lista.reduce((s, p) => s + (p.comision?.esperada ?? 0), 0);
  const totalPorCobrar = lista.reduce((s, p) => s + (p.comision?.porCobrar ?? 0), 0);

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Pólizas</h1>
          <p className="subtitulo">
            {sesion.rol === 'ADMIN'
              ? 'Todas las pólizas de la empresa.'
              : sesion.rol === 'COACH'
                ? 'Pólizas de tu equipo.'
                : 'Tus pólizas.'}
          </p>
        </div>
        <Link href="/emision" className="boton">
          Cargar emisión
        </Link>
      </div>

      <div className="fila-acciones" style={{ marginBottom: 14 }}>
        {ESTADOS.map((e) => (
          <Link
            key={e}
            href={e === 'TODAS' ? '/polizas' : `/polizas?estado=${e}`}
            className={filtro === e ? 'boton' : 'boton secundario'}
            style={{ padding: '6px 12px', fontSize: 13 }}
          >
            {e === 'TODAS' ? 'Todas' : ETIQUETA_ESTADO[e]}
          </Link>
        ))}
      </div>

      <div className="panel">
        {lista.length === 0 ? (
          <p className="vacio">No hay pólizas con ese filtro.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Póliza</th>
                <th>Cliente</th>
                <th>Producto</th>
                <th className="num">Aporte</th>
                <th>Emisión</th>
                <th className="num">Inversión 5 años</th>
                {verComisiones && <th className="num">Comisión FF</th>}
                {verComisiones && <th className="num">Por cobrar</th>}
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/polizas/${p.id}`}>{p.numeroPoliza}</Link>
                    {sesion.rol !== 'ASESOR' && (
                      <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>
                        {p.asesorNombre}
                      </div>
                    )}
                  </td>
                  <td>{p.clienteNombre}</td>
                  <td>{p.productoNombre}</td>
                  <td className="num">
                    {dinero(p.prima)}
                    <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>
                      {p.aporteUnico ? 'Aporte único' : ETIQUETA_FRECUENCIA[p.frecuencia]}
                    </div>
                  </td>
                  <td>{fecha(p.fechaEmision)}</td>
                  <td className="num">{dinero(p.inversionPeriodoComisionable)}</td>
                  {verComisiones && (
                    <td className="num">{dinero(p.comision?.esperada ?? 0)}</td>
                  )}
                  {verComisiones && <td className="num">{dinero(p.comision?.porCobrar ?? 0)}</td>}
                  <td>
                    <span className={`etiqueta ${p.estado}`}>{ETIQUETA_ESTADO[p.estado]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5}>
                  {lista.length} póliza{lista.length === 1 ? '' : 's'}
                </td>
                <td className="num">{dinero(totalInversion)}</td>
                {verComisiones && <td className="num">{dinero(totalComision)}</td>}
                {verComisiones && <td className="num">{dinero(totalPorCobrar)}</td>}
                <td />
              </tr>
            </tfoot>
          </table>
        )}
      </div>
    </>
  );
}
