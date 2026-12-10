'use server';
import { cargarContexto } from '@/lib/contexto.ts';
import { reenviarVerificacion } from '@/lib/datos/acceso.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function reenviarConfirmacion(_p: Estado, _datos: FormData): Promise<Estado> {
  const ctx = await cargarContexto();
  if (ctx.correoVerificado) return { ok: 'Tu correo ya está confirmado.' };
  return reenviarVerificacion(ctx.usuarioId);
}
