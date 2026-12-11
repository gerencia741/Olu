// Facebook Messenger e Instagram por la API oficial de Meta (Messenger Platform).
// Un canal = una página de Facebook (Messenger) o una cuenta profesional de
// Instagram conectada a una página. Los webhooks se validan con la firma
// X-Hub-Signature-256, igual que WhatsApp (firmaValida en whatsapp.ts).
//
// Reglas de Meta que importan aquí:
// - Solo se puede responder: la empresa no puede escribir primero.
// - Texto libre hasta 24 h después del último mensaje del cliente. Con el
//   permiso «Human Agent» aprobado, una persona del equipo puede responder
//   hasta 7 días (etiqueta HUMAN_AGENT). Nunca una automatización.
// - Nada de mensajes masivos (campañas).

const API = 'https://graph.facebook.com/v21.0';
const HORA = 60 * 60 * 1000;

export type TipoMeta = 'MESSENGER' | 'INSTAGRAM';

export interface CredencialesMeta {
  /** Token de acceso de la página (de larga duración o de usuario del sistema). */
  token: string;
  /** App Secret de la app de Meta: valida la firma de los webhooks. */
  appSecret: string;
  /** Lo que Meta repite al verificar el webhook. */
  verifyToken: string;
  /** La app tiene aprobado el permiso «Human Agent»: responder hasta 7 días. */
  agenteHumano: boolean;
}

export interface EntranteMeta {
  /** Página (Messenger) o cuenta de Instagram que recibe. */
  cuenta: string;
  /** Id del cliente para esta página (PSID / IGSID). */
  de: string;
  idExterno: string;
  fecha: Date;
  texto: string;
}

export interface EstadoMeta {
  cuenta: string;
  idExterno: string;
  estado: 'ENTREGADO' | 'LEIDO';
}

const ADJUNTOS: Record<string, string> = {
  image: '[Imagen]',
  audio: '[Audio]',
  video: '[Video]',
  file: '[Archivo]',
  location: '[Ubicación]',
  fallback: '[Enlace]',
  template: '[Mensaje con botones]',
  story_mention: '[Te mencionó en una historia]',
  share: '[Publicación compartida]',
  ig_reel: '[Reel]',
  reel: '[Reel]',
  sticker: '[Sticker]',
};

function textoDe(m: Record<string, any>): string {
  const partes: string[] = [];
  if (typeof m.text === 'string' && m.text.trim()) partes.push(m.text);
  for (const a of Array.isArray(m.attachments) ? m.attachments : []) {
    partes.push(ADJUNTOS[String(a?.type)] ?? '[Adjunto]');
  }
  if (m.reply_to?.story) partes.push('[Respondió a una historia]');
  if (!partes.length) partes.push(m.is_unsupported ? '[Mensaje que Meta no deja leer]' : '[Mensaje sin texto]');
  return partes.join('\n');
}

/**
 * Lo que interesa de un webhook de Meta: mensajes de clientes y avisos de
 * entregado / leído. Los "eco" (lo que manda la propia página, también desde
 * la bandeja de Meta) y los mensajes borrados se ignoran.
 */
export function leerWebhookMeta(cuerpo: unknown): { tipo: TipoMeta | null; mensajes: EntranteMeta[]; estados: EstadoMeta[] } {
  const mensajes: EntranteMeta[] = [];
  const estados: EstadoMeta[] = [];
  const objeto = (cuerpo as any)?.object;
  const tipo: TipoMeta | null = objeto === 'page' ? 'MESSENGER' : objeto === 'instagram' ? 'INSTAGRAM' : null;
  const entradas = (cuerpo as any)?.entry;
  if (!tipo || !Array.isArray(entradas)) return { tipo, mensajes, estados };

  for (const entrada of entradas) {
    const cuenta = String(entrada?.id ?? '');
    if (!cuenta) continue;
    for (const ev of Array.isArray(entrada?.messaging) ? entrada.messaging : []) {
      const de = String(ev?.sender?.id ?? '');
      if (ev?.message) {
        const m = ev.message;
        if (m.is_echo || m.is_deleted || !m.mid || !de || de === cuenta) continue;
        mensajes.push({
          cuenta,
          de,
          idExterno: String(m.mid),
          fecha: ev.timestamp ? new Date(Number(ev.timestamp)) : new Date(),
          texto: textoDe(m),
        });
      } else if (ev?.postback && de && de !== cuenta) {
        // Botón tocado en un mensaje (p. ej. «Empezar»).
        mensajes.push({
          cuenta,
          de,
          idExterno: String(ev.postback.mid ?? `postback-${de}-${ev.timestamp}`),
          fecha: ev.timestamp ? new Date(Number(ev.timestamp)) : new Date(),
          texto: String(ev.postback.title ?? ev.postback.payload ?? '[Botón]'),
        });
      } else if (Array.isArray(ev?.delivery?.mids)) {
        for (const mid of ev.delivery.mids) estados.push({ cuenta, idExterno: String(mid), estado: 'ENTREGADO' });
      } else if (ev?.read?.mid) {
        estados.push({ cuenta, idExterno: String(ev.read.mid), estado: 'LEIDO' });
      }
    }
  }
  return { tipo, mensajes, estados };
}

/** Cómo se puede responder ahora. */
export function ventanaMeta(
  ultimoEntranteEn: Date | null,
  ahora: Date,
  agenteHumano: boolean,
): { libre: boolean; agente: boolean; minutos: number } {
  if (!ultimoEntranteEn) return { libre: false, agente: false, minutos: 0 };
  const pasado = ahora.getTime() - ultimoEntranteEn.getTime();
  const libre = pasado < 24 * HORA;
  const agente = !libre && agenteHumano && pasado < 7 * 24 * HORA;
  const limite = libre ? 24 * HORA : agente ? 7 * 24 * HORA : 0;
  return { libre, agente, minutos: limite ? Math.max(0, Math.floor((limite - pasado) / 60_000)) : 0 };
}

async function pedir(token: string, ruta: string, init: { method?: string; body?: object } = {}): Promise<any> {
  const r = await fetch(`${API}/${ruta}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
    body: init.body ? JSON.stringify(init.body) : undefined,
    signal: AbortSignal.timeout(15_000),
  });
  const datos = (await r.json().catch(() => ({}))) as any;
  if (!r.ok) throw new Error(explicarError(datos?.error, r.status));
  return datos;
}

/** Los errores de Meta que más salen, en palabras. */
export function explicarError(e: { code?: number; error_subcode?: number; message?: string } | undefined, status: number): string {
  if (e?.code === 10 && e.error_subcode === 2018278) return 'Pasó la ventana de 24 h: Meta ya no deja responder a este cliente.';
  if (e?.code === 551 || e?.error_subcode === 1545041) return 'Esta persona no está disponible en este momento (bloqueó a la página o borró la conversación).';
  if (e?.code === 190) return 'El token de la página venció o no es válido: vuelve a pegarlo en Configuración → Canales.';
  if (e?.code === 200 || e?.code === 10) return 'La app de Meta no tiene permiso para esto (revisa pages_messaging o instagram_manage_messages).';
  return e?.message ? `Meta: ${e.message}` : `Meta respondió ${status}`;
}

/** Responde a un cliente. "conAgente": fuera de las 24 h con la etiqueta HUMAN_AGENT. */
export async function enviarMeta(cred: CredencialesMeta, para: string, texto: string, conAgente: boolean): Promise<string> {
  const d = await pedir(cred.token, 'me/messages', {
    method: 'POST',
    body: {
      recipient: { id: para },
      ...(conAgente ? { messaging_type: 'MESSAGE_TAG', tag: 'HUMAN_AGENT' } : { messaging_type: 'RESPONSE' }),
      message: { text: texto },
    },
  });
  const id = d?.message_id;
  if (!id) throw new Error('Meta no devolvió el id del mensaje');
  return String(id);
}

/** Nombre del cliente (Meta solo lo da con el token de la página). Si falla, null. */
export async function nombreEnMeta(cred: CredencialesMeta, tipo: TipoMeta, id: string): Promise<string | null> {
  try {
    const campos = tipo === 'MESSENGER' ? 'first_name,last_name' : 'name,username';
    const d = await pedir(cred.token, `${encodeURIComponent(id)}?fields=${campos}`);
    const nombre = tipo === 'MESSENGER' ? [d.first_name, d.last_name].filter(Boolean).join(' ') : d.name || (d.username ? `@${d.username}` : '');
    return String(nombre ?? '').trim().slice(0, 120) || null;
  } catch {
    return null;
  }
}

/** Revisa el token al guardar el canal: devuelve el nombre de la página o cuenta. */
export async function probarMeta(token: string, tipo: TipoMeta, cuenta: string): Promise<{ nombre: string } | { error: string }> {
  try {
    const campos = tipo === 'MESSENGER' ? 'name' : 'username,name';
    const d = await pedir(token, `${encodeURIComponent(cuenta)}?fields=${campos}`);
    return { nombre: String(d.username ? `@${d.username}` : (d.name ?? cuenta)) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'No se pudo hablar con Meta.' };
  }
}
