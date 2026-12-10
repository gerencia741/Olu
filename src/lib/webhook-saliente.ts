import 'server-only';
import { lookup } from 'node:dns/promises';
import { firmar, ipPrivada } from '../automatizaciones/webhook.ts';

/**
 * Manda un POST JSON firmado a otra aplicación. No sigue redirecciones, corta a
 * los 10 s y nunca va a la red interna (se revisa la IP a la que resuelve).
 */
export async function enviarWebhook(url: string, cuerpo: object, secreto: string): Promise<{ ok: true; detalle: string } | { ok: false; detalle: string }> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, detalle: 'Dirección inválida.' };
  }
  const desarrollo = process.env.NODE_ENV !== 'production';
  if (u.protocol !== 'https:' && !(desarrollo && u.protocol === 'http:')) return { ok: false, detalle: 'Solo direcciones https://.' };
  if (u.username || u.password) return { ok: false, detalle: 'La dirección no puede llevar usuario ni contraseña.' };
  try {
    const ips = await lookup(u.hostname, { all: true });
    if (!ips.length || ips.some((x) => ipPrivada(x.address))) {
      if (!(desarrollo && process.env.WEBHOOKS_RED_LOCAL === 'si')) return { ok: false, detalle: 'Esa dirección apunta a una red interna: no está permitida.' };
    }
  } catch {
    return { ok: false, detalle: `No se encontró el servidor ${u.hostname}.` };
  }
  const texto = JSON.stringify(cuerpo);
  try {
    const r = await fetch(u, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'olu-webhooks/1', 'X-Olu-Firma': firmar(secreto, texto) },
      body: texto,
      redirect: 'manual',
      signal: AbortSignal.timeout(10_000),
    });
    if (r.status >= 200 && r.status < 300) return { ok: true, detalle: `Enviado (respuesta ${r.status}).` };
    return { ok: false, detalle: `La otra app respondió ${r.status}.` };
  } catch (e) {
    return { ok: false, detalle: e instanceof Error && e.name === 'TimeoutError' ? 'La otra app tardó más de 10 s.' : 'No se pudo conectar con la otra app.' };
  }
}
