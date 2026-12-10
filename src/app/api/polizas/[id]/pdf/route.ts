// Entrega el PDF de emisión de una póliza. Pasa por aquí (y no por /public)
// para exigir sesión, el módulo encendido y el alcance del rol sobre la póliza.

import { leerSesion } from '@/lib/sesion.ts';
import { exigirContexto, tieneModulo } from '@/lib/contexto.ts';
import { pdfDePoliza } from '@/lib/datos/polizas.ts';

export const dynamic = 'force-dynamic';

export async function GET(_pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await leerSesion())) return new Response('No autorizado', { status: 401 });
  const ctx = await exigirContexto();
  if (!tieneModulo(ctx, 'SEGUROS')) return new Response('No encontrado', { status: 404 });

  const { id } = await params;
  const doc = await pdfDePoliza(ctx, id);
  if (!doc) return new Response('No encontrado', { status: 404 });

  const nombre = doc.numero.replace(/[^A-Za-z0-9._-]/g, '_');
  return new Response(new Uint8Array(doc.contenido), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${nombre}.pdf"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
