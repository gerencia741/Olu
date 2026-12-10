// Vuelta del cliente desde Stripe Checkout: se revisa la sesión con la clave de
// la empresa (no se confía en la URL) y se vuelve al cobro.

import { revisarSesionStripe } from '@/lib/datos/cobros-publico.ts';
import { urlPublica } from '@/lib/datos/cobros.ts';

export const dynamic = 'force-dynamic';

export async function GET(pedido: Request) {
  const u = new URL(pedido.url);
  const token = u.searchParams.get('d') ?? '';
  let r: Awaited<ReturnType<typeof revisarSesionStripe>> = null;
  try {
    r = await revisarSesionStripe(u.searchParams.get('s') ?? '');
  } catch (e) {
    console.error('[cobros] vuelta de stripe', e);
  }
  const destino = r?.token ?? (/^[A-Za-z0-9_-]{20,64}$/.test(token) ? token : null);
  if (!destino) return new Response('Enlace no válido', { status: 404 });
  return Response.redirect(`${urlPublica()}/d/${destino}?pago=${r?.pagado ? 'ok' : 'revisando'}`, 303);
}
