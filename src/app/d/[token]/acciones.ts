'use server';
import { redirect } from 'next/navigation';
import { Limitador } from '@/captura/antispam.ts';
import { ipDelPedido } from '@/lib/datos/publico.ts';
import { pagarConPayphone, pagarConStripe, quitarTarjetaPublica, responderCotizacion } from '@/lib/datos/cobros-publico.ts';

const porIp = new Limitador(20, 10 * 60_000);

export interface EstadoPublico {
  error?: string;
}

async function frenar(): Promise<string | null> {
  return porIp.permitir(await ipDelPedido(), Date.now()) ? null : 'Demasiados intentos. Espera unos minutos.';
}

export async function pagar(token: string, forma: 'STRIPE' | 'PAYPHONE', _p: EstadoPublico): Promise<EstadoPublico> {
  const freno = await frenar();
  if (freno) return { error: freno };
  const r = forma === 'STRIPE' ? await pagarConStripe(token) : await pagarConPayphone(token);
  if ('error' in r) return { error: r.error };
  redirect(r.url);
}

export async function quitarTarjeta(token: string): Promise<void> {
  if (await frenar()) return;
  await quitarTarjetaPublica(token);
  redirect(`/d/${token}?tarjeta=quitada`);
}

export async function responder(token: string, acepta: boolean, _p: EstadoPublico, datos: FormData): Promise<EstadoPublico> {
  const freno = await frenar();
  if (freno) return { error: freno };
  const ok = await responderCotizacion(token, acepta, String(datos.get('comentario') ?? ''));
  if (!ok) return { error: 'Esta cotización ya no se puede responder.' };
  redirect(`/d/${token}?respondido=1`);
}
