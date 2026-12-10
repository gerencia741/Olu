// Enlaces de un solo uso (recuperar clave, confirmar correo). Lógica pura.
// El token va en el correo; en la base solo queda su hash, así que quien lea
// la base no puede usar los enlaces pendientes.

import { createHash, randomBytes } from 'node:crypto';

export const TIPOS_TOKEN = { CLAVE: 60 * 60_000, VERIFICAR: 7 * 24 * 60 * 60_000 } as const;
export type TipoToken = keyof typeof TIPOS_TOKEN;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function nuevoToken(tipo: TipoToken, ahora: number): { token: string; hash: string; venceEn: Date } {
  const token = randomBytes(32).toString('base64url');
  return { token, hash: hashToken(token), venceEn: new Date(ahora + TIPOS_TOKEN[tipo]) };
}

/** Forma de un token válido: 43 caracteres base64url. Lo demás ni se busca. */
export function pareceToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

export function tokenVigente(t: { venceEn: Date; usadoEn: Date | null } | null, ahora: number): boolean {
  return !!t && !t.usadoEn && t.venceEn.getTime() > ahora;
}

/**
 * ¿La sesión se abrió antes del último cambio de clave? Entonces no vale. El
 * token de sesión guarda segundos; se da un segundo de margen por redondeo.
 */
export function sesionAnteriorAlCambio(emitidaSeg: number | undefined, claveCambiadaEn: Date | null): boolean {
  if (!claveCambiadaEn) return false;
  if (emitidaSeg === undefined) return true;
  return emitidaSeg * 1000 + 1000 <= claveCambiadaEn.getTime();
}

export const CLAVE_MINIMA = 8;

/** null si la clave sirve; si no, el motivo. */
export function revisarClave(clave: string, repetida: string, email: string): string | null {
  if (clave.length < CLAVE_MINIMA) return `La contraseña debe tener al menos ${CLAVE_MINIMA} caracteres.`;
  if (clave.length > 200) return 'La contraseña es demasiado larga.';
  if (clave !== repetida) return 'Las dos contraseñas no coinciden.';
  if (clave.trim().toLowerCase() === email.trim().toLowerCase()) return 'La contraseña no puede ser tu correo.';
  return null;
}
