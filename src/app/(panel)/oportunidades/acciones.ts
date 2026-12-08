'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { eliminarOportunidad, guardarOportunidad, moverOportunidad } from '@/lib/datos/oportunidades.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string | null, _previo: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  const r = await guardarOportunidad(ctx, id, datos);
  if ('error' in r) return { error: r.error };
  revalidatePath('/oportunidades');
  if (!id) redirect(`/oportunidades/${r.id}`);
  return { ok: 'Oportunidad guardada' };
}

export async function mover(id: string, etapaId: string): Promise<boolean> {
  const ctx = await exigirContexto();
  const ok = await moverOportunidad(ctx, id, etapaId);
  revalidatePath('/oportunidades');
  revalidatePath('/');
  return ok;
}

export async function eliminar(id: string): Promise<void> {
  const ctx = await exigirContexto();
  await eliminarOportunidad(ctx, id);
  revalidatePath('/oportunidades');
  redirect('/oportunidades');
}
