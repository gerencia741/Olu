'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { cerrarConversacion, enviarEnConversacion, iniciarConversacion, marcarLeida } from '@/lib/datos/conversaciones.ts';
import { sincronizarCorreo } from '@/lib/datos/canales.ts';
import { reanudarIA, resumirConversacion, sugerirRespuesta } from '@/lib/datos/ia.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Un mensaje cambia la bandeja, la ficha del contacto y el contador de la barra.
function refrescar() {
  revalidatePath('/', 'layout');
}

export async function responder(id: string, _previo: Estado, datos: FormData): Promise<Estado> {
  const r = await enviarEnConversacion(await exigirContexto(), id, datos);
  refrescar();
  return r;
}

export async function iniciar(contactoId: string, _previo: Estado, datos: FormData): Promise<Estado> {
  const r = await iniciarConversacion(await exigirContexto(), contactoId, datos);
  refrescar();
  if (r.conversacionId && !r.error) redirect(`/conversaciones/${r.conversacionId}`);
  return r;
}

export async function cerrar(id: string, cerrada: boolean): Promise<void> {
  await cerrarConversacion(await exigirContexto(), id, cerrada);
  refrescar();
}

export async function revisarCorreo(): Promise<void> {
  const ctx = await exigirContexto();
  await sincronizarCorreo(ctx.empresaId);
  refrescar();
}

export async function sugerir(id: string): Promise<Estado & { texto?: string; aviso?: string }> {
  return sugerirRespuesta(await exigirContexto(), id);
}

export async function resumir(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const r = await resumirConversacion(await exigirContexto(), id);
  refrescar();
  return r;
}

export async function iaEnConversacion(id: string, reanudar: boolean): Promise<void> {
  await reanudarIA(await exigirContexto(), id, reanudar);
  refrescar();
}

export async function leer(id: string): Promise<void> {
  if (await marcarLeida(await exigirContexto(), id)) refrescar();
}
