'use server';
import { revalidatePath } from 'next/cache';
import { activarProveedor, guardarProveedor, quitarProveedor, TIPOS_PROVEEDOR, type TipoProveedor } from '@/lib/datos/proveedores-pago.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

const valido = (t: string): t is TipoProveedor => (TIPOS_PROVEEDOR as string[]).includes(t);

export async function guardar(tipo: string, _p: Estado, datos: FormData): Promise<Estado> {
  if (!valido(tipo)) return { error: 'Inválido.' };
  const r = await guardarProveedor(tipo, datos);
  if (r.ok) revalidatePath('/configuracion/cobros');
  return r;
}

export async function activar(tipo: string, activo: boolean): Promise<void> {
  if (!valido(tipo)) return;
  await activarProveedor(tipo, activo);
  revalidatePath('/configuracion/cobros');
}

export async function quitar(tipo: string): Promise<void> {
  if (!valido(tipo)) return;
  await quitarProveedor(tipo);
  revalidatePath('/configuracion/cobros');
}
