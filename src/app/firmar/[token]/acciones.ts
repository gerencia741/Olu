'use server';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { Limitador } from '@/captura/antispam.ts';
import { ipDelPedido } from '@/lib/datos/publico.ts';
import { firmarContrato, rechazarContrato } from '@/lib/datos/contratos-publico.ts';

const porIp = new Limitador(20, 10 * 60_000);

export interface EstadoFirma {
  error?: string;
}

export async function firmar(token: string, _p: EstadoFirma, datos: FormData): Promise<EstadoFirma> {
  const ip = await ipDelPedido();
  if (!porIp.permitir(ip, Date.now())) return { error: 'Demasiados intentos. Espera unos minutos.' };
  const r = await firmarContrato(token, {
    nombre: String(datos.get('nombre') ?? ''),
    imagen: String(datos.get('firma') ?? ''),
    acepto: datos.get('acepto') === 'si',
    ip,
    agente: (await headers()).get('user-agent'),
  });
  if (!r.ok) return { error: r.error };
  redirect(`/firmar/${token}?firmado=1`);
}

export async function rechazar(token: string, _p: EstadoFirma, datos: FormData): Promise<EstadoFirma> {
  if (!porIp.permitir(await ipDelPedido(), Date.now())) return { error: 'Demasiados intentos. Espera unos minutos.' };
  const ok = await rechazarContrato(token, String(datos.get('motivo') ?? ''));
  if (!ok) return { error: 'Este contrato ya no se puede responder.' };
  redirect(`/firmar/${token}?rechazado=1`);
}
