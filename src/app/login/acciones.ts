'use server';
import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/prisma.ts';
import { crearSesion } from '@/lib/sesion.ts';
import type { Rol } from '@/dominio/tipos.ts';

const Entrada = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido'),
  password: z.string().min(1, 'Escribe tu contraseña'),
});

export interface EstadoLogin {
  error?: string;
}

export async function ingresar(_previo: EstadoLogin, datos: FormData): Promise<EstadoLogin> {
  const leido = Entrada.safeParse({
    email: datos.get('email'),
    password: datos.get('password'),
  });
  if (!leido.success) return { error: leido.error.issues[0].message };

  const usuario = await prisma.usuario.findUnique({ where: { email: leido.data.email } });

  // Mismo mensaje para usuario inexistente, clave mala e inactivo:
  // no le confirmamos a nadie que un correo existe en el sistema.
  const generico = { error: 'Correo o contraseña incorrectos' };
  if (!usuario || !usuario.activo) return generico;

  const valida = await bcrypt.compare(leido.data.password, usuario.passwordHash);
  if (!valida) return generico;

  await crearSesion({
    id: usuario.id,
    nombre: usuario.nombre,
    email: usuario.email,
    rol: usuario.rol as Rol,
  });

  redirect('/');
}

export async function salir(): Promise<void> {
  const { cerrarSesion } = await import('@/lib/sesion.ts');
  await cerrarSesion();
  redirect('/login');
}
