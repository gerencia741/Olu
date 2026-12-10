import 'server-only';
import nodemailer from 'nodemailer';

// Correos que manda olú mismo (recuperar clave, confirmar correo), no los de
// cada empresa (esos salen de sus propios canales). Se configura con:
//   CORREO_SMTP_HOST, CORREO_SMTP_PUERTO (587), CORREO_SMTP_USUARIO,
//   CORREO_SMTP_CLAVE y CORREO_REMITENTE ("olú <no-responder@tudominio.com>").
// Sirve cualquier proveedor SMTP: Amazon SES, Postmark, Resend, Brevo...

export function correoSistemaConfigurado(): boolean {
  return !!(process.env.CORREO_SMTP_HOST && process.env.CORREO_REMITENTE);
}

let transporte: ReturnType<typeof nodemailer.createTransport> | null = null;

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
    const puerto = Number(process.env.CORREO_SMTP_PUERTO) || 587;
    transporte ??= nodemailer.createTransport({
      host: process.env.CORREO_SMTP_HOST,
      port: puerto,
      secure: puerto === 465,
      auth: process.env.CORREO_SMTP_USUARIO ? { user: process.env.CORREO_SMTP_USUARIO, pass: process.env.CORREO_SMTP_CLAVE } : undefined,
      connectionTimeout: 15_000,
    });
    await transporte.sendMail({ from: process.env.CORREO_REMITENTE, to: d.para, subject: d.asunto, text: d.texto });
    return true;
  } catch (e) {
    console.error('[correo-sistema] no se pudo enviar', d.asunto, e);
    return false;
  }
}
