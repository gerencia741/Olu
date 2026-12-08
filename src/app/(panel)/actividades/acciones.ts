'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import { crearActividad, eliminarActividad, marcarTarea } from '@/lib/datos/actividades.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Una actividad cambia la ficha, la lista de tareas y el contador de la barra:
// se revalida todo el panel.
function refrescar() {
  revalidatePath('/', 'layout');
}

export async function crear(_previo: Estado, datos: FormData): Promise<Estado> {
  const r = await crearActividad(await exigirContexto(), datos);
  if (r.ok) refrescar();
  return r;
}

export async function marcar(id: string, hecha: boolean): Promise<void> {
  await marcarTarea(await exigirContexto(), id, hecha);
  refrescar();
}

export async function eliminar(id: string): Promise<void> {
  await eliminarActividad(await exigirContexto(), id);
  refrescar();
}
