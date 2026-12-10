// WhatsApp Business por la API oficial de Meta (Cloud API).
// Lo que Meta manda al webhook se valida con la firma X-Hub-Signature-256
// (HMAC SHA-256 del cuerpo con el App Secret) antes de mirar el contenido.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { soloDigitos } from './comun.ts';

const API = 'https://graph.facebook.com/v21.0';

export interface CredencialesWhatsApp {
  /** Token de acceso permanente (usuario del sistema de Meta Business). */
  token: string;
  /** App Secret de la app de Meta: valida la firma de los webhooks. */
  appSecret: string;
  /** Lo que Meta repite al verificar el webhook. */
  verifyToken: string;
}

export interface EntranteWhatsApp {
  phoneNumberId: string;
  de: string;
  nombre: string | null;
  idExterno: string;
  fecha: Date;
  texto: string;
}

export interface EstadoWhatsApp {
  phoneNumberId: string;
  idExterno: string;
  estado: 'ENVIADO' | 'ENTREGADO' | 'LEIDO' | 'FALLIDO';
  error: string | null;
}

export function firmaValida(cuerpoCrudo: string, cabecera: string | null, appSecret: string): boolean {
  if (!cabecera?.startsWith('sha256=') || !appSecret) return false;
  const esperada = createHmac('sha256', appSecret).update(cuerpoCrudo, 'utf8').digest();
  const recibida = Buffer.from(cabecera.slice(7), 'hex');
  return recibida.length === esperada.length && timingSafeEqual(recibida, esperada);
}

const TIPOS_SIN_TEXTO: Record<string, string> = {
  image: '[Imagen]',
  audio: '[Audio]',
  voice: '[Nota de voz]',
  video: '[Video]',
  document: '[Documento]',
  sticker: '[Sticker]',
  location: '[Ubicación]',
  contacts: '[Contacto compartido]',
  reaction: '[Reacción]',
};

function textoDe(m: Record<string, any>): string {
  switch (m.type) {
    case 'text':
      return String(m.text?.body ?? '');
    case 'button':
      return String(m.button?.text ?? '[Botón]');
    case 'interactive':
      return String(m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? '[Respuesta]');
    case 'image':
    case 'video':
    case 'document':
      return m[m.type]?.caption ? `${TIPOS_SIN_TEXTO[m.type]} ${m[m.type].caption}` : TIPOS_SIN_TEXTO[m.type];
    case 'reaction':
      return `[Reacción ${m.reaction?.emoji ?? ''}]`.replace(' ]', ']');
    default:
      return TIPOS_SIN_TEXTO[m.type] ?? '[Mensaje no compatible]';
  }
}

const ESTADOS: Record<string, EstadoWhatsApp['estado']> = {
  sent: 'ENVIADO',
  delivered: 'ENTREGADO',
  read: 'LEIDO',
  failed: 'FALLIDO',
};

/** Saca mensajes y cambios de estado del cuerpo que manda Meta. Ignora lo que no entiende. */
export function leerWebhook(cuerpo: unknown): { mensajes: EntranteWhatsApp[]; estados: EstadoWhatsApp[] } {
  const mensajes: EntranteWhatsApp[] = [];
  const estados: EstadoWhatsApp[] = [];
  const entradas = (cuerpo as any)?.entry;
  if (!Array.isArray(entradas)) return { mensajes, estados };

  for (const entrada of entradas) {
    for (const cambio of Array.isArray(entrada?.changes) ? entrada.changes : []) {
      const v = cambio?.value;
      const phoneNumberId = String(v?.metadata?.phone_number_id ?? '');
      if (!phoneNumberId) continue;
      const nombres = new Map<string, string>();
      for (const c of Array.isArray(v.contacts) ? v.contacts : []) {
        if (c?.wa_id && c?.profile?.name) nombres.set(String(c.wa_id), String(c.profile.name));
      }
      for (const m of Array.isArray(v.messages) ? v.messages : []) {
        if (!m?.id || !m?.from) continue;
        const de = soloDigitos(String(m.from));
        mensajes.push({
          phoneNumberId,
          de,
          nombre: nombres.get(String(m.from)) ?? null,
          idExterno: String(m.id),
          fecha: m.timestamp ? new Date(Number(m.timestamp) * 1000) : new Date(),
          texto: textoDe(m),
        });
      }
      for (const s of Array.isArray(v.statuses) ? v.statuses : []) {
        const estado = ESTADOS[s?.status];
        if (!s?.id || !estado) continue;
        const e = Array.isArray(s.errors) ? s.errors[0] : null;
        estados.push({
          phoneNumberId,
          idExterno: String(s.id),
          estado,
          error: e ? String(e.error_data?.details ?? e.title ?? e.message ?? 'Error de WhatsApp') : null,
        });
      }
    }
  }
  return { mensajes, estados };
}

async function llamar(cred: CredencialesWhatsApp, phoneNumberId: string, cuerpo: object): Promise<string> {
  const r = await fetch(`${API}/${encodeURIComponent(phoneNumberId)}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cred.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', ...cuerpo }),
    signal: AbortSignal.timeout(15_000),
  });
  const datos = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) {
    throw new Error(datos?.error?.error_data?.details ?? datos?.error?.message ?? `WhatsApp respondió ${r.status}`);
  }
  const id = datos?.messages?.[0]?.id;
  if (!id) throw new Error('WhatsApp no devolvió el id del mensaje');
  return String(id);
}

export function enviarTexto(cred: CredencialesWhatsApp, phoneNumberId: string, para: string, texto: string) {
  return llamar(cred, phoneNumberId, { to: soloDigitos(para), type: 'text', text: { body: texto, preview_url: true } });
}

/**
 * Plantilla aprobada en Meta. Es lo unico que se puede mandar fuera de la
 * ventana de 24 h. "parametros" llena {{1}}, {{2}}... del cuerpo, en orden.
 */
export function enviarPlantilla(
  cred: CredencialesWhatsApp,
  phoneNumberId: string,
  para: string,
  nombre: string,
  idioma: string,
  parametros: string[] = [],
) {
  return llamar(cred, phoneNumberId, {
    to: soloDigitos(para),
    type: 'template',
    template: {
      name: nombre,
      language: { code: idioma },
      ...(parametros.length
        ? { components: [{ type: 'body', parameters: parametros.map((t) => ({ type: 'text', text: t || '-' })) }] }
        : {}),
    },
  });
}
