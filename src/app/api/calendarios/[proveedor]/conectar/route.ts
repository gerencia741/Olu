import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { enlaceConectar } from '@/lib/datos/calendarios-conectados.ts';
import { proveedorDisponible } from '@/lib/calendarios.ts';

// Manda a la persona a autorizar su calendario (Google u Outlook).
export async function GET(_req: Request, { params }: { params: Promise<{ proveedor: string }> }) {
  const ctx = await exigirContexto();
  const proveedor = (await params).proveedor.toUpperCase();
  if ((proveedor !== 'GOOGLE' && proveedor !== 'MICROSOFT') || !proveedorDisponible(proveedor)) redirect('/agenda/calendario');
  redirect(enlaceConectar(ctx, proveedor));
}
