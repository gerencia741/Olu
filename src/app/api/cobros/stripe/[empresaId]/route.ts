// Aviso opcional de la cuenta de Stripe de una empresa (checkout.session.completed).
// No se confía en el cuerpo: solo se toma el id del evento y se lee desde Stripe
// con la clave de esa empresa. Así no hace falta guardar otro secreto.

import { avisoStripe } from '@/lib/datos/cobros-publico.ts';

export const dynamic = 'force-dynamic';

export async function POST(pedido: Request, { params }: { params: Promise<{ empresaId: string }> }) {
  const { empresaId } = await params;
  let id = '';
  try {
    const cuerpo = (await pedido.json()) as { id?: unknown };
    id = typeof cuerpo.id === 'string' ? cuerpo.id : '';
  } catch {
    return new Response('Cuerpo inválido', { status: 400 });
  }
  try {
    const ok = await avisoStripe(empresaId, id);
    return ok ? Response.json({ recibido: true }) : new Response('No encontrado', { status: 404 });
  } catch (e) {
    console.error('[cobros] aviso de stripe', e);
    return new Response('Error', { status: 500 });
  }
}
