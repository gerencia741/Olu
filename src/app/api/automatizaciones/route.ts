// Revisa los disparadores por tiempo (cada 10 min), ejecuta los pasos de
// automatizaciones que ya tocan y el siguiente lote de cada campaña. Para servidores sin
// proceso permanente: un cron lo llama cada minuto con
//   Authorization: Bearer <CRON_SECRET>

import { timingSafeEqual } from 'node:crypto';
import { procesarPendientes, revisarDisparadoresDeTiempo } from '@/lib/datos/automatizaciones.ts';
import { procesarCampanas } from '@/lib/datos/campanas.ts';
import { revisarIntentosPago } from '@/lib/datos/cobros-publico.ts';
import { procesarCobrosRecurrentes } from '@/lib/datos/cobros-recurrentes.ts';
import { sincronizarPendientes } from '@/lib/datos/calendarios-conectados.ts';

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
  const porTiempo = await revisarDisparadoresDeTiempo();
  const ejecutadas = await procesarPendientes();
  const enviadosCampanas = await procesarCampanas();
  return Response.json({ ejecutadas, porTiempo, enviadosCampanas, pagosConfirmados: await revisarIntentosPago(), cobrosRecurrentes: await procesarCobrosRecurrentes(), citasAlCalendario: await sincronizarPendientes() });
}

export const GET = POST;
