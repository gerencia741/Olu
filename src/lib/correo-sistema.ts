import 'server-only';
import nodemailer from 'nodemailer';
import { leerRemitente } from '../nucleo/remitente.ts';

// Correos que manda olú mismo (recuperar clave, confirmar correo), no los de
// cada empresa (esos salen de sus propios canales). Dos formas de enviarlos:
//
// - API de Brevo por HTTPS: CORREO_BREVO_API_KEY y CORREO_REMITENTE. Sirve
//   donde el hosting bloquea SMTP (Railway lo bloquea fuera del plan Pro).
// - SMTP, cualquier proveedor (Amazon SES, Postmark, Resend, Brevo...):
//   CORREO_SMTP_HOST, CORREO_SMTP_PUERTO (587), CORREO_SMTP_USUARIO,
//   CORREO_SMTP_CLAVE y CORREO_REMITENTE.
//
// CORREO_REMITENTE va como "olú <no-responder@tudominio.com>". Si están las
// dos, se usa la API.

export function correoSistemaConfigurado(): boolean {
  return !!((process.env.CORREO_BREVO_API_KEY || process.env.CORREO_SMTP_HOST) && process.env.CORREO_REMITENTE);
}

let transporte: ReturnType<typeof nodemailer.createTransport> | null = null;

async function porSmtp(d: { para: string; asunto: string; texto: string }): Promise<void> {
  const puerto = Number(process.env.CORREO_SMTP_PUERTO) || 587;
  transporte ??= nodemailer.createTransport({
    host: process.env.CORREO_SMTP_HOST,
    port: puerto,
    secure: puerto === 465,
    auth: process.env.CORREO_SMTP_USUARIO ? { user: process.env.CORREO_SMTP_USUARIO, pass: process.env.CORREO_SMTP_CLAVE } : undefined,
    connectionTimeout: 15_000,
  });
  await transporte.sendMail({ from: process.env.CORREO_REMITENTE, to: d.para, subject: d.asunto, text: d.texto });
}

async function porApiBrevo(d: { para: string; asunto: string; texto: string }): Promise<void> {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.CORREO_BREVO_API_KEY!, 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({
      sender: leerRemitente(process.env.CORREO_REMITENTE!),
      to: [{ email: d.para }],
      subject: d.asunto,
      textContent: d.texto,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!r.ok) {
    // El cuerpo de error de Brevo dice el motivo (remitente sin verificar, clave inválida...).
    const motivo = (await r.text().catch(() => '')).slice(0, 300);
    throw new Error(`Brevo respondió ${r.status}: ${motivo}`);
  }
}

/**
 * Envía un correo de la plataforma. Sin configuración, en desarrollo lo
 * muestra en la consola del servidor (para poder seguir el enlace); en
 * producción lo registra como error. Nunca lanza: quien lo llama no debe
 * revelar si el correo salió o no.
 */
export async function enviarCorreoSistema(d: { para: string; asunto: string; texto: string }): Promise<boolean> {
  if (!correoSistemaConfigurado()) {
    if (process.env.NODE_ENV === 'production') {
      console.error('[correo-sistema] sin configurar: no se envió', d.asunto);
    } else {
      console.info(`[correo-sistema] (desarrollo, no se envía)\nPara: ${d.para}\nAsunto: ${d.asunto}\n\n${d.texto}\n`);
    }
    return false;
  }
  try {
    if (process.env.CORREO_BREVO_API_KEY) await porApiBrevo(d);
    else await porSmtp(d);
    return true;
  } catch (e) {
    console.error('[correo-sistema] no se pudo enviar', d.asunto, e);
    return false;
  }
}
