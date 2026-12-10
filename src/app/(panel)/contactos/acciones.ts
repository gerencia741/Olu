'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { eliminarContacto, guardarContacto } from '@/lib/datos/contactos.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string | null, _previo: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  const r = await guardarContacto(ctx, id, datos);
  if ('error' in r) return { error: r.error };
  revalidatePath('/contactos');
  if (!id) redirect(`/contactos/${r.id}`);
  return { ok: 'Contacto guardado' };
}

export async function eliminar(id: string): Promise<void> {
  const ctx = await exigirContexto();
  if (!(await eliminarContacto(ctx, id))) redirect(`/contactos/`);
  revalidatePath('/contactos');
  redirect('/contactos');
}
