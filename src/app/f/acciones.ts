'use server';
import { enviarFormulario, type ResultadoEnvio } from '@/lib/datos/captura.ts';

export async function enviarPublico(
  empresaSlug: string,
  slug: string,
  paginaId: string | null,
  _previo: ResultadoEnvio,
  datos: FormData,
): Promise<ResultadoEnvio> {
  try {
    return await enviarFormulario(empresaSlug, slug, paginaId, datos);
  } catch (e) {
    console.error('[formulario público]', e);
    return { error: 'No se pudo enviar. Inténtalo otra vez en un momento.' };
  }
}
