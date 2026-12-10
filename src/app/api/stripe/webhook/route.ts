// Stripe avisa aquí los cambios de cada suscripción. Solo se acepta lo que
// viene firmado con STRIPE_WEBHOOK_SECRET; la firma se revisa sobre el cuerpo
// tal cual llegó, sin parsearlo antes.

import { stripe } from '@/lib/stripe.ts';
import { procesarEventoStripe } from '@/lib/datos/suscripcion.ts';

export const dynamic = 'force-dynamic';

export async function POST(pedido: Request) {
  const s = stripe();
  const secreto = process.env.STRIPE_WEBHOOK_SECRET;
  if (!s || !secreto) return new Response('Cobro no configurado', { status: 503 });

  const firma = pedido.headers.get('stripe-signature');
  if (!firma) return new Response('Falta la firma', { status: 400 });
  const cuerpo = await pedido.text();

  let evento;
  try {
    evento = s.webhooks.constructEvent(cuerpo, firma, secreto);
  } catch {
    return new Response('Firma inválida', { status: 400 });
  }

  try {
    await procesarEventoStripe(evento);
  } catch (e) {
    // 500: Stripe lo reintenta más tarde.
    console.error('[stripe] error al procesar', evento.type, evento.id, e);
    return new Response('Error', { status: 500 });
  }
  return Response.json({ recibido: true });
}
