'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import {
  activarAutomatizacion,
  detenerEjecucion,
  eliminarAutomatizacion,
  guardarAutomatizacion,
} from '@/lib/datos/automatizaciones.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarAutomatizacion(await exigirContexto(), id, String(datos.get('json') ?? ''));
  revalidatePath('/automatizaciones', 'layout');
  if (!id && r.id && !r.error) redirect(`/automatizaciones/${r.id}`);
  return { ok: r.ok, error: r.error };
}

export async function activar(id: string, activa: boolean): Promise<void> {
  await activarAutomatizacion(await exigirContexto(), id, activa);
  revalidatePath('/automatizaciones', 'layout');
}

export async function eliminar(id: string): Promise<void> {
  await eliminarAutomatizacion(await exigirContexto(), id);
  revalidatePath('/automatizaciones', 'layout');
  redirect('/automatizaciones');
}

export async function detener(id: string, automatizacionId: string): Promise<void> {
  await detenerEjecucion(await exigirContexto(), id);
  revalidatePath(`/automatizaciones/${automatizacionId}`);
}
