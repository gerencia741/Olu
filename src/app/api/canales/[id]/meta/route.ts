// Webhook de Facebook Messenger e Instagram (Meta). Cada canal tiene su URL:
//   /api/canales/<id del canal>/meta
// GET: Meta verifica la URL con el verify token del canal.
// POST: mensajes y avisos de entregado / leído. Se rechaza si la firma no
// cuadra con el App Secret.

import { timingSafeEqual } from 'node:crypto';
import { descifrar } from '@/canales/cifrado.ts';
import { firmaValida } from '@/canales/whatsapp.ts';
import { leerWebhookMeta, nombreEnMeta, type CredencialesMeta } from '@/canales/meta.ts';
import { canalParaWebhook, yaConversa } from '@/lib/datos/canales.ts';
import { actualizarEstado, recibirMensaje } from '@/lib/datos/conversaciones.ts';

export const dynamic = 'force-dynamic';

const MAXIMO_BYTES = 1_000_000;

function iguales(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

async function credencialesDe(id: string) {
  const canal = await canalParaWebhook(id);
  if (!canal || (canal.tipo !== 'MESSENGER' && canal.tipo !== 'INSTAGRAM')) return null;
  try {
    return { canal: { ...canal, tipo: canal.tipo as 'MESSENGER' | 'INSTAGRAM' }, cred: descifrar<CredencialesMeta>(canal.credenciales) };
  } catch {
    return null;
  }
}

export async function GET(pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(pedido.url);
  const datos = await credencialesDe((await params).id);
  const token = url.searchParams.get('hub.verify_token') ?? '';
  if (datos && url.searchParams.get('hub.mode') === 'subscribe' && iguales(token, datos.cred.verifyToken)) {
    return new Response(url.searchParams.get('hub.challenge') ?? '', { status: 200 });
  }
  return new Response('Prohibido', { status: 403 });
}

export async function POST(pedido: Request, { params }: { params: Promise<{ id: string }> }) {
  const datos = await credencialesDe((await params).id);
  if (!datos) return new Response('No encontrado', { status: 404 });

  const crudo = await pedido.text();
  if (crudo.length > MAXIMO_BYTES) return new Response('Muy grande', { status: 413 });
  if (!firmaValida(crudo, pedido.headers.get('x-hub-signature-256'), datos.cred.appSecret)) {
    return new Response('Firma inválida', { status: 401 });
  }

  let cuerpo: unknown;
  try {
    cuerpo = JSON.parse(crudo);
  } catch {
    return new Response('JSON inválido', { status: 400 });
  }

  const { canal, cred } = datos;
  const { tipo, mensajes, estados } = leerWebhookMeta(cuerpo);
  // Solo lo que es de esta página o cuenta, y del tipo del canal.
  if (tipo !== canal.tipo) return new Response('ok', { status: 200 });
  for (const m of mensajes.filter((x) => x.cuenta === canal.identificador)) {
    const nombre = (await yaConversa(canal.empresaId, canal.id, m.de)) ? null : await nombreEnMeta(cred, tipo, m.de);
    await recibirMensaje(canal.empresaId, canal.id, {
      de: m.de,
      nombre,
      texto: m.texto,
      asunto: null,
      idExterno: m.idExterno,
      fecha: m.fecha,
    });
  }
  for (const s of estados.filter((x) => x.cuenta === canal.identificador)) {
    await actualizarEstado(canal.empresaId, s.idExterno, s.estado, null);
  }
  return new Response('ok', { status: 200 });
}
