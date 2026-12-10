'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import {
  cancelarCampana,
  confirmarCampana,
  duplicarCampana,
  eliminarCampana,
  enviarPrueba,
  guardarCampana,
  quitarBaja,
} from '@/lib/datos/campanas.ts';
import { localAUtc } from '@/nucleo/fechas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarCampana(await exigirContexto(), id, datos);
  revalidatePath('/campanas', 'layout');
  if (!id && r.id && !r.error) redirect(`/campanas/${r.id}`);
  return { ok: r.ok, error: r.error };
}

export async function enviar(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  let cuando: Date | null = null;
  if (String(datos.get('modo')) === 'programar') {
    cuando = localAUtc(String(datos.get('fecha') ?? ''), ctx.empresa.zonaHoraria);
    if (!cuando) return { error: 'Elige la fecha y la hora del envío.' };
  }
  const r = await confirmarCampana(ctx, id, cuando);
  revalidatePath('/campanas', 'layout');
  return r;
}

export async function prueba(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  return enviarPrueba(await exigirContexto(), id);
}

export async function cancelar(id: string): Promise<void> {
  await cancelarCampana(await exigirContexto(), id);
  revalidatePath('/campanas', 'layout');
}

export async function duplicar(id: string): Promise<void> {
  const nueva = await duplicarCampana(await exigirContexto(), id);
  revalidatePath('/campanas', 'layout');
  if (nueva) redirect(`/campanas/${nueva}`);
}

export async function eliminar(id: string): Promise<void> {
  await eliminarCampana(await exigirContexto(), id);
  revalidatePath('/campanas', 'layout');
  redirect('/campanas');
}

export async function volverARecibir(contactoId: string, tipo: 'CORREO' | 'WHATSAPP'): Promise<void> {
  await quitarBaja(await exigirContexto(), contactoId, tipo);
  revalidatePath(`/contactos/${contactoId}`);
}
