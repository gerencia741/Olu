'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { eliminarProducto, guardarProducto } from '@/lib/datos/productos.ts';
import { guardarTabla } from '@/lib/datos/polizas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string | null, _previo: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  const r = await guardarProducto(ctx, id, datos);
  if ('error' in r) return { error: r.error };
  revalidatePath('/productos');
  if (!id) redirect(`/productos/${r.id}`);
  return { ok: 'Producto guardado' };
}

export async function eliminar(id: string, _previo: Estado, _datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  const aviso = await eliminarProducto(ctx, id);
  revalidatePath('/productos');
  if (aviso) return { ok: aviso };
  redirect('/productos');
}

export async function guardarTablaComision(id: string, _previo: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  const error = await guardarTabla(ctx, id, datos);
  if (error) return { error };
  revalidatePath(`/productos/${id}`);
  return { ok: 'Tabla de comisión guardada. Las pólizas ya emitidas conservan la tabla con que se vendieron.' };
}
