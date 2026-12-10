'use server';
import { revalidatePath } from 'next/cache';
import { exigirAdminPlataforma, ajustarSuscripcion, guardarPlan } from '@/lib/datos/plataforma.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function ajustar(empresaId: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await ajustarSuscripcion(await exigirAdminPlataforma(), empresaId, datos);
  revalidatePath('/plataforma', 'layout');
  return r;
}

export async function guardar(planId: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarPlan(await exigirAdminPlataforma(), planId, datos);
  revalidatePath('/plataforma', 'layout');
  return r;
}
