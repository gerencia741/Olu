// URL de respuesta de PayPhone (la misma para todas las empresas): llega con
// ?id=<transacción>&clientTransactionId=<nuestro id>. Hay que confirmar en
// menos de 5 minutos o PayPhone reversa el pago.

import { volverDePayphone } from '@/lib/datos/cobros-publico.ts';
import { urlPublica } from '@/lib/datos/cobros.ts';

export const dynamic = 'force-dynamic';

export async function GET(pedido: Request) {
  const u = new URL(pedido.url);
  const r = await volverDePayphone(Number(u.searchParams.get('id')), u.searchParams.get('clientTransactionId') ?? '');
  if (!r) return new Response('Enlace no válido', { status: 404 });
  return Response.redirect(`${urlPublica()}/d/${r.token}?pago=${r.pagado ? 'ok' : 'fallo'}`, 303);
}
