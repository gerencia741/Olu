'use server';
import { redirect } from 'next/navigation';
import { Limitador } from '@/captura/antispam.ts';
import { ipDelPedido } from '@/lib/datos/publico.ts';
import { calificar, comentar } from '@/lib/datos/resenas-publico.ts';

const porIp = new Limitador(20, 10 * 60_000);

async function permitido() {
  return porIp.permitir(await ipDelPedido(), Date.now());
}

export async function elegirEstrellas(token: string, datos: FormData): Promise<void> {
  if (await permitido()) await calificar(token, Number(datos.get('estrellas')));
  redirect(`/resena/${token}`);
}

export async function dejarComentario(token: string, datos: FormData): Promise<void> {
  if (await permitido()) await comentar(token, String(datos.get('comentario') ?? ''));
  redirect(`/resena/${token}?gracias=1`);
}
