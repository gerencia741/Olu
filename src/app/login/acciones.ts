'use server';
import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { comoSistema } from '@/lib/db.ts';
import { cerrarSesion, crearSesion, leerSesion } from '@/lib/sesion.ts';

const Entrada = z.object({
  email: z.string().trim().toLowerCase().email('Correo inválido'),
  password: z.string().min(1, 'Escribe tu contraseña'),
});

export interface EstadoLogin {
  error?: string;
}

export async function ingresar(_previo: EstadoLogin, datos: FormData): Promise<EstadoLogin> {
  const leido = Entrada.safeParse({ email: datos.get('email'), password: datos.get('password') });
  if (!leido.success) return { error: leido.error.issues[0].message };

  // Mismo mensaje para correo inexistente, clave mala o cuenta inactiva:
  // no le confirmamos a nadie que un correo existe.
  const generico = { error: 'Correo o contraseña incorrectos' };

  const acceso = await comoSistema(async (tx) => {
    const u = await tx.usuario.findUnique({ where: { email: leido.data.email } });
    if (!u || !u.activo) return null;
    if (!(await bcrypt.compare(leido.data.password, u.passwordHash))) return null;
    const m = await tx.membresia.findFirst({
      where: { usuarioId: u.id, activo: true },
      orderBy: { empresa: { nombre: 'asc' } },
    });
    return m ? { usuarioId: u.id, empresaId: m.empresaId } : 'SIN_EMPRESA';
  });

  if (!acceso) return generico;
  if (acceso === 'SIN_EMPRESA') return { error: 'Tu usuario no tiene acceso a ninguna empresa activa.' };

  await crearSesion(acceso);
  redirect('/');
}

export async function cambiarEmpresa(datos: FormData): Promise<void> {
  const sesion = await leerSesion();
  if (!sesion) redirect('/login');
  const empresaId = String(datos.get('empresaId') ?? '');

  const pertenece = await comoSistema((tx) =>
    tx.membresia.findFirst({ where: { usuarioId: sesion.usuarioId, empresaId, activo: true } }),
  );
  if (pertenece) await crearSesion({ usuarioId: sesion.usuarioId, empresaId });
  redirect('/');
}

export async function salir(): Promise<void> {
  await cerrarSesion();
  redirect('/login');
}
