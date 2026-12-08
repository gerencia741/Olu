import 'server-only';
import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import type { Rol } from '../dominio/tipos.ts';

const COOKIE = 'ff_sesion';
const DURACION_HORAS = 12;

function clave(): Uint8Array {
  const secreto = process.env.SESSION_SECRET;
  if (!secreto || secreto.length < 32) {
    throw new Error('Falta SESSION_SECRET (minimo 32 caracteres) en las variables de entorno.');
  }
  return new TextEncoder().encode(secreto);
}

export interface Sesion {
  id: string;
  nombre: string;
  email: string;
  rol: Rol;
}

export async function crearSesion(usuario: Sesion): Promise<void> {
  const token = await new SignJWT({ ...usuario })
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
    return {
      id: String(payload.id),
      nombre: String(payload.nombre),
      email: String(payload.email),
      rol: payload.rol as Rol,
    };
  } catch {
    return null;
  }
}
