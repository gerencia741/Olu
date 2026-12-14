'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { eliminarCalendario, guardarCalendario } from '@/lib/datos/agenda.ts';
import { eliminarFormulario, eliminarPagina, guardarFormulario, guardarPagina, publicarPagina } from '@/lib/datos/captura.ts';
import { eliminarEncuesta, guardarEncuesta } from '@/lib/datos/encuestas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

type Guardar = (ctx: Awaited<ReturnType<typeof exigirContexto>>, id: string | null, datos: FormData) => Promise<Estado & { id?: string }>;

async function guardarY(base: string, guardar: Guardar, id: string | null, datos: FormData): Promise<Estado> {
  const r = await guardar(await exigirContexto(), id, datos);
  revalidatePath('/captura', 'layout');
  if (!id && r.id && !r.error) redirect(`${base}/${r.id}`);
  return { ok: r.ok, error: r.error };
}

export async function guardarCal(id: string | null, _p: Estado, datos: FormData) {
  return guardarY('/captura/calendarios', guardarCalendario, id, datos);
}
export async function guardarForm(id: string | null, _p: Estado, datos: FormData) {
  return guardarY('/captura/formularios', guardarFormulario, id, datos);
}
export async function guardarPag(id: string | null, _p: Estado, datos: FormData) {
  return guardarY('/captura/paginas', guardarPagina, id, datos);
}

export async function publicar(id: string, publicada: boolean): Promise<void> {
  await publicarPagina(await exigirContexto(), id, publicada);
  revalidatePath('/captura', 'layout');
}

export async function borrarCal(id: string): Promise<void> {
  await eliminarCalendario(await exigirContexto(), id);
  revalidatePath('/captura', 'layout');
  redirect('/captura/calendarios');
}
export async function borrarForm(id: string): Promise<void> {
  await eliminarFormulario(await exigirContexto(), id);
  revalidatePath('/captura', 'layout');
  redirect('/captura/formularios');
}
export async function borrarPag(id: string): Promise<void> {
  await eliminarPagina(await exigirContexto(), id);
  revalidatePath('/captura', 'layout');
  redirect('/captura/paginas');
}

export async function guardarEnc(id: string | null, _p: Estado, datos: FormData) {
  return guardarY('/captura/encuestas', guardarEncuesta, id, datos);
}
export async function borrarEnc(id: string): Promise<void> {
  await eliminarEncuesta(await exigirContexto(), id);
  revalidatePath('/captura', 'layout');
  redirect('/captura/encuestas');
}
