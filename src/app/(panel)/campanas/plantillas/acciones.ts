'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import {
  duplicarPlantillaCorreo,
  eliminarPlantillaCorreo,
  guardarPlantillaCorreo,
  probarPlantillaCorreo,
} from '@/lib/datos/plantillas-correo.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarPlantillaCorreo(await exigirContexto(), id, datos);
  revalidatePath('/campanas/plantillas', 'layout');
  return { ok: r.ok, error: r.error };
}

export async function probar(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  return probarPlantillaCorreo(await exigirContexto(), id, datos);
}

export async function crear(datos: FormData): Promise<void> {
  const nueva = await duplicarPlantillaCorreo(await exigirContexto(), { inicial: String(datos.get('inicial') ?? 'BLANCO') });
  revalidatePath('/campanas/plantillas');
  if (nueva) redirect(`/campanas/plantillas/${nueva}`);
}

export async function duplicar(id: string): Promise<void> {
  const nueva = await duplicarPlantillaCorreo(await exigirContexto(), { id });
  revalidatePath('/campanas/plantillas');
  if (nueva) redirect(`/campanas/plantillas/${nueva}`);
}

export async function eliminar(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const r = await eliminarPlantillaCorreo(await exigirContexto(), id);
  if (r.error) return { error: r.error };
  revalidatePath('/campanas', 'layout');
  redirect('/campanas/plantillas');
}
