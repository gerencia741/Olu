// Cifrado de credenciales de canales (tokens de WhatsApp, claves de correo).
// AES-256-GCM con la clave CIFRADO_SECRET (32 bytes en base64). Si alguien
// obtiene una copia de la base, sin esa clave no puede usar las credenciales.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const VERSION = 'v1';

function clave(): Buffer {
  const texto = process.env.CIFRADO_SECRET;
  const k = texto ? Buffer.from(texto, 'base64') : Buffer.alloc(0);
  if (k.length !== 32) {
    throw new Error('Falta CIFRADO_SECRET (32 bytes en base64) en las variables de entorno.');
  }
  return k;
}

export function cifrar(datos: object, k: Buffer = clave()): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', k, iv);
  const cuerpo = Buffer.concat([c.update(JSON.stringify(datos), 'utf8'), c.final()]);
  return [VERSION, iv.toString('base64'), c.getAuthTag().toString('base64'), cuerpo.toString('base64')].join(':');
}

export function descifrar<T = Record<string, string>>(texto: string, k: Buffer = clave()): T {
  const [version, iv, etiqueta, cuerpo] = texto.split(':');
  if (version !== VERSION || !iv || !etiqueta || !cuerpo) throw new Error('Credenciales con formato desconocido');
  const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(etiqueta, 'base64'));
  const plano = Buffer.concat([d.update(Buffer.from(cuerpo, 'base64')), d.final()]).toString('utf8');
  return JSON.parse(plano) as T;
}
