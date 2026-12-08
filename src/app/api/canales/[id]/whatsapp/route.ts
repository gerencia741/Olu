// Webhook de WhatsApp Business (Meta). Cada canal tiene su propia URL:
//   /api/canales/<id del canal>/whatsapp
// GET: Meta verifica la URL con el verify token del canal.
// POST: mensajes y estados. Se rechaza si la firma no cuadra con el App Secret.

import { timingSafeEqual } from 'node:crypto';
import { descifrar } from '@/canales/cifrado.ts';
import { firmaValida, leerWebhook, type CredencialesWhatsApp } from '@/canales/whatsapp.ts';
import { canalParaWebhook } from '@/lib/datos/canales.ts';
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
  if (!canal || canal.tipo !== 'WHATSAPP') return null;
  try {
    return { canal, cred: descifrar<CredencialesWhatsApp>(canal.credenciales) };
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

  const { canal } = datos;
  const { mensajes, estados } = leerWebhook(cuerpo);
  // Solo lo que corresponde al número de este canal.
  for (const m of mensajes.filter((x) => x.phoneNumberId === canal.identificador)) {
    await recibirMensaje(canal.empresaId, canal.id, {
      de: m.de,
      nombre: m.nombre,
      texto: m.texto,
      asunto: null,
      idExterno: m.idExterno,
      fecha: m.fecha,
    });
  }
  for (const s of estados.filter((x) => x.phoneNumberId === canal.identificador)) {
    await actualizarEstado(canal.empresaId, s.idExterno, s.estado, s.error);
  }
  return new Response('ok', { status: 200 });
}
