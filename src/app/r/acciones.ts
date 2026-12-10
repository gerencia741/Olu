'use server';
import { reservar, type ResultadoReserva } from '@/lib/datos/agenda.ts';

export async function reservarPublico(empresaSlug: string, slug: string, _previo: ResultadoReserva, datos: FormData): Promise<ResultadoReserva> {
  try {
    return await reservar(empresaSlug, slug, datos);
  } catch (e) {
    console.error('[reserva pública]', e);
    return { error: 'No se pudo reservar. Inténtalo otra vez en un momento.' };
  }
}
