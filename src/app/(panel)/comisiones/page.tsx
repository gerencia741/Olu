import { exigirAdmin } from '@/lib/permisos.ts';
import { prisma } from '@/lib/prisma.ts';
import { guardarFactores } from './acciones.ts';

export const dynamic = 'force-dynamic';

const ORDINALES = ['1er', '2do', '3ro', '4to', '5to', '6to', '7mo'];

export default async function PaginaComisiones() {
  await exigirAdmin();

  const productos = await prisma.producto.findMany({ orderBy: { codigo: 'asc' } });
  const maxAnios = Math.max(
    ...productos.map((p) => (JSON.parse(p.factores) as number[]).length),
    5,
  );

  return (
    <>
      <h1>Tabla de comisiones</h1>
      <p className="subtitulo">
        Porcentaje que Investors paga a FF sobre el aporte anualizado de cada año. Un cambio aquí
        solo afecta a las pólizas que se emitan de aquí en adelante: cada póliza guarda los factores
        con los que se vendió.
      </p>

      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Producto</th>
              <th>Modalidad</th>
              {Array.from({ length: maxAnios }, (_, i) => (
                <th key={i} className="num">
                  {ORDINALES[i] ?? `Año ${i + 1}`}
                </th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {productos.map((p) => {
              const factores = JSON.parse(p.factores) as number[];
              return (
                <tr key={p.codigo}>
                  <td>
                    <strong>{p.codigo}</strong>
                    <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>{p.nombre}</div>
                  </td>
                  <td style={{ fontSize: 13 }}>
                    {p.modalidad === 'APORTE_UNICO' ? 'Aporte único' : `${p.plazoAnios} años`}
                  </td>
                  {Array.from({ length: maxAnios }, (_, i) => (
                    <td key={i} className="num">
                      {i < factores.length ? (
                        <input
                          form={`f-${p.codigo}`}
                          name="factor"
                          type="number"
                          step="0.01"
                          min="0"
                          defaultValue={(factores[i] * 100).toFixed(2)}
                          style={{ width: 78, textAlign: 'right' }}
                        />
                      ) : (
                        <span style={{ color: 'var(--texto-suave)' }}>—</span>
                      )}
                    </td>
                  ))}
                  <td>
                    <form action={guardarFactores} id={`f-${p.codigo}`}>
                      <input type="hidden" name="codigo" value={p.codigo} />
                      <button
                        type="submit"
                        className="secundario"
                        style={{ padding: '6px 12px', fontSize: 13 }}
                      >
                        Guardar
                      </button>
                    </form>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <p className="subtitulo" style={{ marginTop: 14 }}>
        Los valores van en porcentaje: escribe <strong>65</strong> para 65%.
      </p>
    </>
  );
}
