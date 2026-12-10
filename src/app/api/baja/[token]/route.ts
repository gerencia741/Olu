// Baja en un clic (RFC 8058): Gmail, Outlook y Apple Mail muestran
// "Cancelar suscripción" y llaman aquí con POST, sin abrir ninguna página.

import { darDeBaja } from '@/lib/datos/campanas.ts';

export const dynamic = 'force-dynamic';

export async function POST(_pedido: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const ok = await darDeBaja(token);
  return new Response(ok ? 'Listo' : 'Enlace no válido', { status: ok ? 200 : 404 });
}
