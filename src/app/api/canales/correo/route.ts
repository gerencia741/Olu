// Lee los buzones de correo de todas las empresas. Lo llama un cron cada
// pocos minutos con la cabecera  Authorization: Bearer <CRON_SECRET>.
// Sin CRON_SECRET configurado, no responde.

import { timingSafeEqual } from 'node:crypto';
import { sincronizarCorreo } from '@/lib/datos/canales.ts';

export const dynamic = 'force-dynamic';

function autorizado(cabecera: string | null): boolean {
  const secreto = process.env.CRON_SECRET;
  if (!secreto || secreto.length < 16 || !cabecera) return false;
  const a = Buffer.from(cabecera);
  const b = Buffer.from(`Bearer ${secreto}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(pedido: Request) {
  if (!autorizado(pedido.headers.get('authorization'))) return new Response('No encontrado', { status: 404 });
  const r = await sincronizarCorreo();
  return Response.json({ leidos: r.leidos, errores: r.errores.length });
}

export const GET = POST;
