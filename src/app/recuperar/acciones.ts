'use server';
import { cambiarClaveConEnlace, pedirRecuperacion } from '@/lib/datos/acceso.ts';

export interface EstadoAcceso {
  error?: string;
  ok?: string;
}

export async function pedir(_p: EstadoAcceso, datos: FormData): Promise<EstadoAcceso> {
  return pedirRecuperacion(String(datos.get('email') ?? ''));
}

export async function cambiar(token: string, _p: EstadoAcceso, datos: FormData): Promise<EstadoAcceso> {
  const r = await cambiarClaveConEnlace(token, String(datos.get('password') ?? ''), String(datos.get('repetida') ?? ''));
  return r.ok ? { ok: 'Listo: tu contraseña cambió. Las sesiones abiertas en otros equipos se cerraron.' } : { error: r.error };
}
