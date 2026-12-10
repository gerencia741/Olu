// Correo: se envia por SMTP y se lee el buzon por IMAP, con cualquier
// proveedor (Google Workspace, Microsoft 365, el hosting propio...).

import nodemailer from 'nodemailer';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { normalizarCorreo, quitarCitado } from './comun.ts';

export interface CredencialesCorreo {
  smtpHost: string;
  smtpPuerto: number;
  imapHost: string;
  imapPuerto: number;
  usuario: string;
  clave: string;
}

export interface EstadoBuzon {
  uidValidity?: string;
  ultimoUid?: number;
}

export interface CorreoEntrante {
  de: string;
  nombre: string | null;
  asunto: string;
  texto: string;
  idExterno: string;
  fecha: Date;
}

export async function enviarCorreo(
  cred: CredencialesCorreo,
  d: {
    de: string;
    nombreRemitente: string;
    para: string;
    asunto: string;
    texto: string;
    /** Versión con diseño; el texto va igual, para quien no ve HTML. */
    html?: string;
    enRespuestaA?: string | null;
    /** Cabeceras extra (p. ej. List-Unsubscribe en las campañas). */
    cabeceras?: Record<string, string>;
  },
): Promise<string> {
  const transporte = nodemailer.createTransport({
    host: cred.smtpHost,
    port: cred.smtpPuerto,
    secure: cred.smtpPuerto === 465,
    auth: { user: cred.usuario, pass: cred.clave },
    connectionTimeout: 15_000,
  });
  const r = await transporte.sendMail({
    from: { name: d.nombreRemitente, address: d.de },
    to: d.para,
    subject: d.asunto,
    text: d.texto,
    ...(d.html ? { html: d.html } : {}),
    ...(d.enRespuestaA ? { inReplyTo: d.enRespuestaA, references: [d.enRespuestaA] } : {}),
    ...(d.cabeceras ? { headers: d.cabeceras } : {}),
  });
  return r.messageId;
}

const POR_LECTURA = 50;

/**
 * Trae los correos nuevos de la bandeja de entrada desde la ultima lectura.
 * La primera vez solo marca dónde está el buzón: no importa el historial.
 */
export async function leerBuzon(
  cred: CredencialesCorreo,
  estado: EstadoBuzon,
): Promise<{ correos: CorreoEntrante[]; estado: EstadoBuzon }> {
  const cliente = new ImapFlow({
    host: cred.imapHost,
    port: cred.imapPuerto,
    secure: cred.imapPuerto === 993,
    auth: { user: cred.usuario, pass: cred.clave },
    logger: false,
  });
  await cliente.connect();
  const correos: CorreoEntrante[] = [];
  try {
    const buzon = await cliente.mailboxOpen('INBOX', { readOnly: true });
    const validez = String(buzon.uidValidity);
    const ultimoActual = Number(buzon.uidNext) - 1;
    if (!estado.ultimoUid || estado.uidValidity !== validez) {
      return { correos, estado: { uidValidity: validez, ultimoUid: ultimoActual } };
    }

    let ultimo = estado.ultimoUid;
    if (ultimoActual > ultimo) {
      const desde = ultimo + 1;
      const hasta = Math.min(ultimoActual, ultimo + POR_LECTURA);
      for await (const m of cliente.fetch(`${desde}:${hasta}`, { uid: true, source: true }, { uid: true })) {
        ultimo = Math.max(ultimo, Number(m.uid));
        if (!m.source) continue;
        const p = await simpleParser(m.source);
        const remitente = p.from?.value?.[0];
        if (!remitente?.address) continue;
        correos.push({
          de: normalizarCorreo(remitente.address),
          nombre: remitente.name || null,
          asunto: p.subject ?? '(sin asunto)',
          texto: quitarCitado(p.text ?? '').slice(0, 50_000) || '(sin texto)',
          idExterno: p.messageId ?? `uid-${validez}-${m.uid}`,
          fecha: p.date ?? new Date(),
        });
      }
    }
    return { correos, estado: { uidValidity: validez, ultimoUid: ultimo } };
  } finally {
    await cliente.logout().catch(() => {});
  }
}
