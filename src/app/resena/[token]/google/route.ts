// Lleva al cliente a escribir la reseña en Google y anota que fue.

import { irAGoogle } from '@/lib/datos/resenas-publico.ts';

export const dynamic = 'force-dynamic';

export async function GET(pedido: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const destino = await irAGoogle(token);
  return Response.redirect(destino ?? new URL(`/resena/${token}`, pedido.url).toString(), 303);
}
