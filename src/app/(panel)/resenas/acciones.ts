'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import { guardarConfigResenas, marcarAtendida, pedirResena } from '@/lib/datos/resenas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardarConfig(_p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarConfigResenas(await exigirContexto(), datos);
  revalidatePath('/resenas', 'layout');
  return r;
}

export async function pedir(contactoId: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await pedirResena(await exigirContexto(), contactoId, datos);
  revalidatePath('/resenas', 'layout');
  revalidatePath(`/contactos/${contactoId}`);
  return { ok: r.ok, error: r.error };
}

export async function atendida(id: string): Promise<void> {
  await marcarAtendida(await exigirContexto(), id);
  revalidatePath('/resenas', 'layout');
}
