import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';

const COOKIE = 'crm_sesion';
const DURACION_HORAS = 12;

function clave(): Uint8Array {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto || secreto.length < 32) {
    throw new Error('Falta SESSION_SECRET (minimo 32 caracteres) en las variables de entorno.');
  }
  return new TextEncoder().encode(secreto);
}

/**
 * Lo minimo para saber quien es y en que empresa esta. El rol y los permisos
 * NO van en el token: se leen de la base en cada pedido, para que quitar un
 * permiso o desactivar a alguien surta efecto de inmediato.
 */
export interface Sesion {
  usuarioId: string;
  empresaId: string;
  /** Segundos desde 1970 en que se abrió (para cerrarla si luego cambia la clave). */
  emitida?: number;
}

export async function crearSesion(s: Sesion): Promise<void> {
  const token = await new SignJWT({ u: s.usuarioId, e: s.empresaId })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${DURACION_HORAS}h`)
    .sign(clave());

  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: DURACION_HORAS * 3600,
  });
}

export async function cerrarSesion(): Promise<void> {
  (await cookies()).delete(COOKIE);
}

export async function leerSesion(): Promise<Sesion | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, clave());
    if (typeof payload.u !== 'string' || typeof payload.e !== 'string') return null;
    return { usuarioId: payload.u, empresaId: payload.e, emitida: payload.iat };
  } catch {
    return null;
  }
}
