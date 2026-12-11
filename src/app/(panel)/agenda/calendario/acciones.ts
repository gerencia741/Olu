'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import { desconectarCalendario, guardarOpcionesCalendario } from '@/lib/datos/calendarios-conectados.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardarOpciones(_p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarOpcionesCalendario(await exigirContexto(), datos);
  revalidatePath('/agenda/calendario');
  return r;
}

export async function desconectar(_p: Estado, _d: FormData): Promise<Estado> {
  const r = await desconectarCalendario(await exigirContexto());
  revalidatePath('/agenda/calendario');
  return r;
}
