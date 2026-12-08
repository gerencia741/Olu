import Link from 'next/link';
import { asesoresVisibles, exigirSesion } from '@/lib/permisos.ts';
import { prisma } from '@/lib/prisma.ts';
import { dinero, fecha, ETIQUETA_ESTADO } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaClientes() {
  const sesion = await exigirSesion();
  const ids = await asesoresVisibles(sesion);

  const clientes = await prisma.cliente.findMany({
    where: ids === null ? {} : { asesorId: { in: ids } },
    include: {
      asesor: { select: { nombre: true } },
      polizas: {
        select: { id: true, numeroPoliza: true, estado: true, prima: true, fechaEmision: true },
      },
    },
    orderBy: { apellidos: 'asc' },
  });

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Clientes</h1>
          <p className="subtitulo">
            {clientes.length} cliente{clientes.length === 1 ? '' : 's'}
            {sesion.rol === 'COACH' ? ' en tu equipo' : sesion.rol === 'ASESOR' ? ' tuyos' : ''}.
          </p>
        </div>
        <Link href="/emision" className="boton">
          Cargar emisión
        </Link>
      </div>

      <div className="panel">
        {clientes.length === 0 ? (
          <p className="vacio">
            Todavía no hay clientes. Se crean solos al <Link href="/emision">cargar una emisión</Link>.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Documento</th>
                <th>Contacto</th>
                {sesion.rol !== 'ASESOR' && <th>Asesor</th>}
                <th>Pólizas</th>
              </tr>
            </thead>
            <tbody>
              {clientes.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>
                      {c.apellidos} {c.nombres}
                    </strong>
                    <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>
                      Desde {fecha(c.creadoEn)}
                    </div>
                  </td>
                  <td>{c.documento}</td>
                  <td style={{ fontSize: 13 }}>
                    {c.email ?? '—'}
                    {c.telefono && (
                      <div style={{ color: 'var(--texto-suave)' }}>{c.telefono}</div>
                    )}
                  </td>
                  {sesion.rol !== 'ASESOR' && <td>{c.asesor.nombre}</td>}
                  <td>
                    {c.polizas.length === 0 ? (
                      '—'
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        {c.polizas.map((p) => (
                          <span key={p.id}>
                            <Link href={`/polizas/${p.id}`}>{p.numeroPoliza}</Link>{' '}
                            <span className={`etiqueta ${p.estado}`} style={{ fontSize: 11 }}>
                              {ETIQUETA_ESTADO[p.estado]}
                            </span>{' '}
                            <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}>
                              {dinero(p.prima)}
                            </span>
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
