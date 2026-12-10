import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { cargarProducto } from '@/lib/datos/productos.ts';
import { CamposFormulario } from '@/componentes/CamposFormulario.tsx';
import { Formulario } from '@/componentes/Formulario.tsx';
import { eliminar, guardar, guardarTablaComision } from '../acciones.ts';
import { MODALIDADES } from '@/modulos/seguros/reglas.ts';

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

      {id && d.tabla && (
        <section>
          <h2>Tabla de comisión</h2>
          <p className="tenue">
            Lo que la aseguradora le paga a {ctx.empresa.nombre} sobre los aportes de cada año de póliza. Solo la ve quien
            tiene permiso de comisiones.
            {d.tabla.polizas > 0 &&
              ` Hay ${d.tabla.polizas} póliza(s) de este producto: conservan la tabla con que se emitieron.`}
          </p>
          <Formulario accion={guardarTablaComision.bind(null, id)} boton={d.tabla.existe ? 'Guardar tabla' : 'Crear tabla'}>
            <div className="pareja tres">
              <div className="campo">
                <label htmlFor="modalidad">Modalidad</label>
                <select id="modalidad" name="modalidad" defaultValue={d.tabla.modalidad}>
                  {Object.entries(MODALIDADES).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="plazoAnios">Plazo en años</label>
                <input id="plazoAnios" name="plazoAnios" type="number" min="1" max="60" defaultValue={d.tabla.plazoAnios ?? ''} />
                <span className="ayuda">Vacío en aporte único.</span>
              </div>
              <div className="campo">
                <label htmlFor="codigo">Código en el PDF</label>
                <input id="codigo" name="codigo" maxLength={40} defaultValue={d.tabla.codigo} placeholder="EVO_20" />
                <span className="ayuda">Para comprobar el producto contra el PDF de emisión.</span>
              </div>
            </div>
            <div className="campo">
              <label htmlFor="factores">Porcentaje de comisión por año</label>
              <input id="factores" name="factores" required defaultValue={d.tabla.factores} placeholder="65; 6.75; 6.25; 2.8; 1.8" />
              <span className="ayuda">Año 1; año 2; … separados por punto y coma. Se aplican sobre lo que el cliente aporta ese año.</span>
            </div>
          </Formulario>
        </section>
      )}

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
