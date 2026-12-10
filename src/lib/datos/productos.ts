import 'server-only';
import { enEmpresa, puede, type Contexto } from '../contexto.ts';
import { auditar, definicionesVisibles, entradaCampos, numero, texto } from './comun.ts';
import { fusionar, leerValores, recortar } from '@/nucleo/campos.ts';
import type { ResultadoGuardar } from './contactos.ts';
import { tablaDeProducto } from './polizas.ts';

export async function listarProductos(ctx: Contexto, busqueda: string) {
  return enEmpresa(ctx, async (tx) => {
    const defs = await definicionesVisibles(ctx, tx, 'PRODUCTO');
    const q = busqueda.trim();
    const filas = await tx.producto.findMany({
      where: q
        ? {
            OR: [
              { nombre: { contains: q, mode: 'insensitive' } },
              { sku: { contains: q, mode: 'insensitive' } },
              { categoria: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {},
      orderBy: [{ activo: 'desc' }, { nombre: 'asc' }],
    });
    return {
      defs,
      productos: filas.map((p) => ({
        id: p.id,
        nombre: p.nombre,
        sku: p.sku,
        categoria: p.categoria,
        precio: numero(p.precio),
        existencias: p.existencias,
        activo: p.activo,
        campos: recortar(p.campos, defs),
      })),
    };
  });
}

export async function cargarProducto(ctx: Contexto, id: string | null) {
  return enEmpresa(ctx, async (tx) => {
    const defs = await definicionesVisibles(ctx, tx, 'PRODUCTO');
    if (!id) return { defs, producto: null };
    const p = await tx.producto.findUnique({ where: { id } });
    if (!p) return null;
    return {
      defs,
      tabla: await tablaDeProducto(ctx, tx, id),
      producto: {
        id: p.id,
        nombre: p.nombre,
        sku: p.sku ?? '',
        categoria: p.categoria ?? '',
        precio: numero(p.precio),
        existencias: p.existencias,
        activo: p.activo,
        campos: recortar(p.campos, defs),
      },
    };
  });
}

export async function guardarProducto(ctx: Contexto, id: string | null, datos: FormData): Promise<ResultadoGuardar> {
  if (!puede(ctx, 'CATALOGO')) return { error: 'Tu rol no puede editar el catálogo' };
  const nombre = texto(datos, 'nombre');
  if (!nombre) return { error: 'Escribe el nombre del producto' };
  const precio = Number(texto(datos, 'precio').replace(',', '.') || 0);
  if (!Number.isFinite(precio) || precio < 0) return { error: 'Precio inválido' };
  const exTexto = texto(datos, 'existencias');
  const existencias = exTexto === '' ? null : Math.floor(Number(exTexto));
  if (existencias !== null && (!Number.isFinite(existencias) || existencias < 0)) return { error: 'Existencias inválidas' };

  return enEmpresa(ctx, async (tx) => {
    const defs = await definicionesVisibles(ctx, tx, 'PRODUCTO');
    const { valores, errores } = leerValores(defs, entradaCampos(datos));
    if (Object.keys(errores).length) return { error: Object.values(errores).join('. ') };

    const base = {
      nombre,
      sku: texto(datos, 'sku') || null,
      categoria: texto(datos, 'categoria') || null,
      precio,
      existencias,
      activo: datos.get('activo') === 'si',
    };

    if (!id) {
      const p = await tx.producto.create({ data: { ...base, empresaId: ctx.empresaId, campos: valores } });
      return { id: p.id };
    }
    const actual = await tx.producto.findUnique({ where: { id } });
    if (!actual) return { error: 'No encontrado' };
    await tx.producto.update({ where: { id }, data: { ...base, campos: fusionar(actual.campos, valores, defs) } });
    return { id };
  });
}

/** Un producto que ya se uso en oportunidades no se borra: se desactiva. */
export async function eliminarProducto(ctx: Contexto, id: string): Promise<string | null> {
  if (!puede(ctx, 'ELIMINAR') || !puede(ctx, 'CATALOGO')) return 'Tu rol no puede eliminar productos';
  return enEmpresa(ctx, async (tx) => {
    const usos = await tx.oportunidadProducto.count({ where: { productoId: id } });
    if (usos > 0) {
      await tx.producto.update({ where: { id }, data: { activo: false } });
      return 'El producto está en oportunidades: se desactivó en vez de borrarlo.';
    }
    const p = await tx.producto.delete({ where: { id } });
    await auditar(ctx, tx, 'PRODUCTO_ELIMINADO', 'Producto', id, p.nombre);
    return null;
  });
}
