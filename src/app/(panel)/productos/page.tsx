import Link from 'next/link';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { listarProductos } from '@/lib/datos/productos.ts';
import { dinero } from '@/lib/formato.ts';
import { mostrar } from '@/nucleo/campos.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaProductos({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const ctx = await exigirContexto();
  const { defs, productos } = await listarProductos(ctx, q);
  const columnas = defs.filter((d) => d.tipo !== 'TEXTO_LARGO').slice(0, 3);
  const editable = puede(ctx, 'CATALOGO');

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Productos</h1>
          <p className="subtitulo">Catálogo de lo que vende la empresa.</p>
        </div>
        {editable && (
          <Link href="/productos/nuevo" className="boton">
            Nuevo producto
          </Link>
        )}
      </div>

      <form className="busqueda" role="search">
        <input name="q" defaultValue={q} placeholder="Buscar por nombre, código o categoría" />
        <button type="submit" className="secundario">Buscar</button>
      </form>

      <div className="panel">
        {productos.length === 0 ? (
          <p className="vacio">No hay productos{q && ' que coincidan'}.</p>
        ) : (
          <div className="tabla-desplazable">
            <table>
              <thead>
                <tr>
                  <th>Producto</th>
                  {columnas.map((d) => (
                    <th key={d.clave}>{d.etiqueta}</th>
                  ))}
                  <th className="num">Precio</th>
                  <th className="num">Existencias</th>
                </tr>
              </thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id} className={p.activo ? undefined : 'inactivo'}>
                    <td>
                      {editable ? <Link href={`/productos/${p.id}`}><strong>{p.nombre}</strong></Link> : <strong>{p.nombre}</strong>}
                      <div className="tenue">
                        {[p.sku, p.categoria, p.activo ? null : 'Inactivo'].filter(Boolean).join(' · ')}
                      </div>
                    </td>
                    {columnas.map((d) => (
                      <td key={d.clave}>{mostrar(d, p.campos[d.clave], ctx.empresa.moneda)}</td>
                    ))}
                    <td className="num">{p.precio > 0 ? dinero(p.precio, ctx.empresa.moneda) : '—'}</td>
                    <td className="num">{p.existencias ?? '—'}</td>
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
