'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { cambiarEstadoRecurrente, emitirAhora, guardarRecurrente, quitarTarjetaPorEquipo } from '@/lib/datos/cobros-recurrentes.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

function refrescar() {
  revalidatePath('/cobros', 'layout');
}

export async function guardar(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarRecurrente(await exigirContexto(), id, datos);
  if (r.error || !r.id) return r;
  refrescar();
  redirect(`/cobros/recurrentes/${r.id}`);
}

export async function cambiarEstado(id: string, accion: 'PAUSAR' | 'REANUDAR' | 'CANCELAR', _p: Estado, _d: FormData): Promise<Estado> {
  const r = await cambiarEstadoRecurrente(await exigirContexto(), id, accion);
  refrescar();
  return r;
}

export async function emitir(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const r = await emitirAhora(await exigirContexto(), id);
  refrescar();
  return r;
}

export async function quitarTarjeta(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const r = await quitarTarjetaPorEquipo(await exigirContexto(), id);
  refrescar();
  return r;
}
