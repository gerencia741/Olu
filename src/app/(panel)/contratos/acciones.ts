'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import {
  anularContrato,
  crearContrato,
  duplicarContrato,
  eliminarBorradorContrato,
  eliminarPlantilla,
  emitirContrato,
  enviarContrato,
  guardarContrato,
  guardarPlantilla,
} from '@/lib/datos/contratos.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

const refrescar = () => revalidatePath('/contratos', 'layout');

export async function crear(_p: Estado, datos: FormData): Promise<Estado> {
  const r = await crearContrato(await exigirContexto(), datos);
  refrescar();
  if (r.id && !r.error) redirect(`/contratos/${r.id}/editar`);
  return r;
}

export async function guardar(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarContrato(await exigirContexto(), id, datos);
  refrescar();
  if (r.ok) redirect(`/contratos/${id}`);
  return r;
}

export async function emitir(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const r = await emitirContrato(await exigirContexto(), id);
  refrescar();
  return r;
}

export async function enviar(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await enviarContrato(await exigirContexto(), id, datos);
  refrescar();
  return r;
}

export async function anular(id: string): Promise<Estado> {
  const r = await anularContrato(await exigirContexto(), id);
  refrescar();
  return r;
}

export async function duplicar(id: string): Promise<void> {
  const nuevo = await duplicarContrato(await exigirContexto(), id);
  refrescar();
  if (nuevo) redirect(`/contratos/${nuevo}/editar`);
}

export async function eliminar(id: string): Promise<Estado> {
  const ok = await eliminarBorradorContrato(await exigirContexto(), id);
  if (!ok) return { error: 'Solo se borra un borrador.' };
  refrescar();
  redirect('/contratos');
}

export async function guardarPlantillaAccion(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarPlantilla(await exigirContexto(), id, datos);
  refrescar();
  if (r.id && !r.error && !id) redirect(`/contratos/plantillas/${r.id}`);
  return r;
}

export async function eliminarPlantillaAccion(id: string): Promise<Estado> {
  const ok = await eliminarPlantilla(await exigirContexto(), id);
  if (!ok) return { error: 'No se pudo eliminar.' };
  refrescar();
  redirect('/contratos/plantillas');
}
