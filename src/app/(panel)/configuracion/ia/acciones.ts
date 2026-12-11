'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import { guardarConfigIA, probarIA } from '@/lib/datos/ia.ts';
import type { Estado } from '@/componentes/Formulario.tsx';
import type { RespuestaIA } from '@/ia/reglas.ts';

export async function guardar(_p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarConfigIA(await exigirContexto(), datos);
  if (r.ok) revalidatePath('/', 'layout');
  return r;
}

export async function probar(_p: Estado & { respuesta?: RespuestaIA }, datos: FormData): Promise<Estado & { respuesta?: RespuestaIA }> {
  return probarIA(await exigirContexto(), datos);
}
