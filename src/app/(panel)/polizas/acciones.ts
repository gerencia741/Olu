'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirModulo } from '@/lib/contexto.ts';
import * as polizas from '@/lib/datos/polizas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function registrar(datos: FormData): Promise<Exclude<polizas.ResultadoEmision, { id: string }>> {
  const ctx = await exigirModulo('SEGUROS');
  const r = await polizas.registrarPoliza(ctx, datos);
  if ('id' in r) {
    revalidatePath('/polizas');
    redirect(`/polizas/${r.id}`);
  }
  return r;
}

function listo(id: string, error: string | null, ok: string): Estado {
  revalidatePath(`/polizas/${id}`);
  revalidatePath('/polizas');
  revalidatePath('/cartera');
  return error ? { error } : { ok };
}

export async function darDeBaja(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirModulo('SEGUROS');
  return listo(id, await polizas.darDeBaja(ctx, id, datos), 'Póliza dada de baja');
}

export async function reactivar(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const ctx = await exigirModulo('SEGUROS');
  return listo(id, await polizas.reactivarPoliza(ctx, id), 'La póliza vuelve a estar vigente');
}

export async function eliminar(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const ctx = await exigirModulo('SEGUROS');
  const error = await polizas.eliminarPoliza(ctx, id);
  if (error) return { error };
  revalidatePath('/polizas');
  redirect('/polizas');
}

export async function registrarCobro(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirModulo('SEGUROS');
  return listo(id, await polizas.registrarCobro(ctx, id, datos), 'Depósito registrado');
}

export async function eliminarCobro(id: string, cobroId: string): Promise<void> {
  const ctx = await exigirModulo('SEGUROS');
  listo(id, await polizas.eliminarCobro(ctx, cobroId), '');
}
