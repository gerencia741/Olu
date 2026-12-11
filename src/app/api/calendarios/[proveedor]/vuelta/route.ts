import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { completarConexion } from '@/lib/datos/calendarios-conectados.ts';

// Vuelta del proveedor después de autorizar. El resultado se muestra en
// /agenda/calendario con una cookie de un minuto (no en la URL, para que nadie
// arme un enlace que muestre textos inventados).
export async function GET(req: Request, { params }: { params: Promise<{ proveedor: string }> }) {
  const ctx = await exigirContexto();
  const proveedor = (await params).proveedor.toUpperCase();
  const url = new URL(req.url);
  const codigo = url.searchParams.get('code');
  const estado = url.searchParams.get('state') ?? '';
  let aviso: { ok?: string; error?: string };
  if (proveedor !== 'GOOGLE' && proveedor !== 'MICROSOFT') aviso = { error: 'Proveedor desconocido.' };
  else if (url.searchParams.get('error')) aviso = { error: 'No se dio el permiso, así que el calendario no se conectó.' };
  else if (!codigo) aviso = { error: 'El proveedor no devolvió la autorización. Vuelve a intentarlo.' };
  else aviso = await completarConexion(ctx, proveedor, codigo, estado);
  (await cookies()).set('aviso-calendario', JSON.stringify(aviso), { httpOnly: true, sameSite: 'lax', maxAge: 60, path: '/agenda/calendario' });
  redirect('/agenda/calendario');
}
