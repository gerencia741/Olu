import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { cargarProducto } from '@/lib/datos/productos.ts';
import { CamposFormulario } from '@/componentes/CamposFormulario.tsx';
import { Formulario } from '@/componentes/Formulario.tsx';
import { eliminar, guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

/** Sirve para /productos/nuevo y /productos/<id>. */
export default async function FichaProducto({ params }: { params: Promise<{ id: string }> }) {
  const { id: param } = await params;
  const ctx = await exigirContexto();
  if (!puede(ctx, 'CATALOGO')) redirect('/productos');
  const id = param === 'nuevo' ? null : param;
  const d = await cargarProducto(ctx, id);
  if (!d) notFound();
  const p = d.producto;

  return (
    <>
      <p className="miga"><Link href="/productos">← Productos</Link></p>
      <h1>{p ? p.nombre : 'Nuevo producto'}</h1>
      <p className="subtitulo">Los atributos adicionales (marca, año, aseguradora…) se definen en Configuración.</p>

      <Formulario accion={guardar.bind(null, id)} boton={id ? 'Guardar cambios' : 'Crear producto'}>
        <div className="campo">
          <label htmlFor="nombre">Nombre *</label>
          <input id="nombre" name="nombre" required defaultValue={p?.nombre} />
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="sku">Código / SKU</label>
            <input id="sku" name="sku" defaultValue={p?.sku} />
          </div>
          <div className="campo">
            <label htmlFor="categoria">Categoría</label>
            <input id="categoria" name="categoria" defaultValue={p?.categoria} />
          </div>
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="precio">Precio ({ctx.empresa.moneda})</label>
            <input id="precio" name="precio" type="number" step="0.01" min="0" defaultValue={p?.precio ?? ''} />
          </div>
          <div className="campo">
            <label htmlFor="existencias">Existencias</label>
            <input id="existencias" name="existencias" type="number" min="0" defaultValue={p?.existencias ?? ''} />
            <span className="ayuda">Vacío si no se controla inventario (servicios, pólizas…).</span>
          </div>
        </div>
        <div className="campo">
          <label htmlFor="activo">Estado</label>
          <select id="activo" name="activo" defaultValue={p && !p.activo ? 'no' : 'si'}>
            <option value="si">Activo: se puede vender</option>
            <option value="no">Inactivo</option>
          </select>
        </div>
        <CamposFormulario defs={d.defs} valores={p?.campos} />
      </Formulario>

      {id && puede(ctx, 'ELIMINAR') && (
        <div style={{ marginTop: 28 }}>
          <Formulario accion={eliminar.bind(null, id)} boton="Eliminar producto" className="formulario peligro-form">
            {null}
          </Formulario>
        </div>
      )}
    </>
  );
}
