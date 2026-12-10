// Webhooks: avisar a otra aplicación (salida) y recibir avisos (entrada).
// Lógica pura: firma y qué direcciones están prohibidas.

import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * Direcciones a las que un webhook nunca puede ir: la propia máquina, la red
 * interna, la de la nube (169.254.169.254) ... Así nadie usa una
 * automatización para espiar por dentro del servidor (SSRF).
 */
export function ipPrivada(ip: string): boolean {
  const v = ip.toLowerCase().replace(/^\[|\]$/g, '');
  const v4 = v.startsWith('::ffff:') ? v.slice(7) : v;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
    const [a, b] = v4.split('.').map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  return v === '::' || v === '::1' || /^f[cd]/.test(v) || /^fe[89ab]/.test(v) || v.startsWith('ff');
}

/** Cabecera X-Olu-Firma: "sha256=<hex>" del cuerpo con el secreto de la empresa. */
export function firmar(secreto: string, cuerpo: string): string {
  return `sha256=${createHmac('sha256', secreto).update(cuerpo).digest('hex')}`;
}

export function firmaValida(secreto: string, cuerpo: string, firma: string): boolean {
  const a = Buffer.from(firmar(secreto, cuerpo));
  const b = Buffer.from(firma);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function nuevoSecreto(bytes = 24): string {
  return randomBytes(bytes).toString('base64url');
}

const PRIMERO = (o: Record<string, unknown>, claves: string[]) => {
  for (const k of claves) {
    const v = o[k];
    if (typeof v === 'string' && v.trim()) return v.trim();
    if (typeof v === 'number') return String(v);
  }
  return '';
};

/**
 * Lo que manda otra app (Zapier, Make, un formulario externo) a datos de
 * contacto. Acepta nombres en español e inglés y, si viene anidado en
 * "contacto"/"contact"/"data", lo busca ahí.
 */
export function leerAviso(cuerpo: unknown, clavesCampos: string[]) {
  let o = (cuerpo && typeof cuerpo === 'object' && !Array.isArray(cuerpo) ? cuerpo : {}) as Record<string, unknown>;
  for (const k of ['contacto', 'contact', 'data']) {
    if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k])) o = { ...o, ...(o[k] as Record<string, unknown>) };
  }
  let nombres = PRIMERO(o, ['nombres', 'nombre', 'first_name', 'firstName', 'firstname']);
  let apellidos = PRIMERO(o, ['apellidos', 'apellido', 'last_name', 'lastName', 'lastname']);
  const completo = PRIMERO(o, ['nombre_completo', 'full_name', 'fullName', 'name']);
  if (!nombres && completo) {
    const p = completo.split(/\s+/);
    nombres = p[0];
    apellidos ||= p.slice(1).join(' ');
  }
  const etiquetasCrudas = o.etiquetas ?? o.tags;
  const etiquetas = (Array.isArray(etiquetasCrudas) ? etiquetasCrudas.map(String) : typeof etiquetasCrudas === 'string' ? etiquetasCrudas.split(',') : [])
    .map((e) => e.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 20);
  const camposCrudos = (o.campos && typeof o.campos === 'object' ? o.campos : o.custom_fields && typeof o.custom_fields === 'object' ? o.custom_fields : o) as Record<string, unknown>;
  const campos: Record<string, string | string[]> = {};
  for (const k of clavesCampos) {
    const v = camposCrudos[k];
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') campos[k] = String(v);
    else if (Array.isArray(v)) campos[k] = v.map(String);
  }
  return {
    nombres: nombres.slice(0, 120),
    apellidos: apellidos.slice(0, 120),
    email: PRIMERO(o, ['email', 'correo', 'e-mail', 'mail']).toLowerCase().slice(0, 200),
    telefono: PRIMERO(o, ['telefono', 'teléfono', 'phone', 'celular', 'whatsapp', 'mobile']).slice(0, 40),
    origen: PRIMERO(o, ['origen', 'source', 'fuente']).slice(0, 120),
    etiquetas,
    campos,
  };
}
