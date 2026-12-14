'use server';
import { enviarEncuesta, type ResultadoEncuesta } from '@/lib/datos/encuestas.ts';

export async function responderEncuesta(empresaSlug: string, slug: string, _previo: ResultadoEncuesta, datos: FormData): Promise<ResultadoEncuesta> {
  try {
    return await enviarEncuesta(empresaSlug, slug, datos);
  } catch (e) {
    console.error('[encuesta pública]', e);
    return { error: 'No se pudo enviar. Inténtalo otra vez en un momento.' };
  }
}
