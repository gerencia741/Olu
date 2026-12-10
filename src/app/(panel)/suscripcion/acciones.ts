'use server';
import { redirect } from 'next/navigation';
import { cargarContexto } from '@/lib/contexto.ts';
import { abrirPortal, elegirPlan } from '@/lib/datos/suscripcion.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Con cargarContexto y no exigirContexto: una cuenta bloqueada tiene que poder pagar.

async function aStripe(paso: () => Promise<{ url: string } | { error: string }>): Promise<Estado> {
  let r: { url: string } | { error: string };
  try {
    r = await paso();
  } catch (e) {
    console.error('[stripe]', e);
    return { error: 'Stripe no respondió como esperábamos. Inténtalo otra vez en un momento.' };
  }
  if ('error' in r) return { error: r.error };
  redirect(r.url); // fuera del try: redirect funciona lanzando una excepción
}

export async function elegir(codigo: string, _p: Estado, _datos: FormData): Promise<Estado> {
  const ctx = await cargarContexto();
  return aStripe(() => elegirPlan(ctx, codigo));
}

export async function portal(_p: Estado, _datos: FormData): Promise<Estado> {
  const ctx = await cargarContexto();
  return aStripe(() => abrirPortal(ctx));
}
