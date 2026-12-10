'use server';
import { redirect } from 'next/navigation';
import { darDeBaja } from '@/lib/datos/campanas.ts';

export async function confirmarBaja(token: string): Promise<void> {
  await darDeBaja(token);
  redirect(`/baja/${encodeURIComponent(token)}?listo=1`);
}
