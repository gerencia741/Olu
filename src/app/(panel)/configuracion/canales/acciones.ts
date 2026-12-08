'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import { activarCanal, eliminarCanal, guardarCanal, simularEntrante } from '@/lib/datos/canales.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

function refrescar() {
  revalidatePath('/', 'layout');
}

export async function guardar(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarCanal(await exigirContexto(), id, datos);
  if (r.ok) refrescar();
  return r;
}

export async function activar(id: string, activo: boolean): Promise<void> {
  await activarCanal(await exigirContexto(), id, activo);
  refrescar();
}

export async function eliminar(id: string): Promise<void> {
  await eliminarCanal(await exigirContexto(), id);
  refrescar();
}

export async function simular(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await simularEntrante(await exigirContexto(), id, datos);
  refrescar();
  return r;
}
