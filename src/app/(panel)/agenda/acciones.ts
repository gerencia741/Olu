'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import { agendarCita, cambiarEstadoCita, reprogramarCita } from '@/lib/datos/agenda.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Una cita cambia la agenda, la ficha del contacto y el contador de la barra.
function refrescar() {
  revalidatePath('/', 'layout');
}

export async function agendar(_previo: Estado, datos: FormData): Promise<Estado> {
  const r = await agendarCita(await exigirContexto(), datos);
  if (r.ok) refrescar();
  return r;
}

export async function cambiarEstado(id: string, estado: string): Promise<void> {
  await cambiarEstadoCita(await exigirContexto(), id, estado);
  refrescar();
}

export async function mover(id: string, _previo: Estado, datos: FormData): Promise<Estado> {
  const r = await reprogramarCita(await exigirContexto(), id, datos);
  if (r.ok) refrescar();
  return r;
}
