'use server';
import bcrypt from 'bcryptjs';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/prisma.ts';
import { exigirSesion } from '@/lib/permisos.ts';

async function soloAdmin() {
  const sesion = await exigirSesion();
  if (sesion.rol !== 'ADMIN') redirect('/');
  return sesion;
}

const Nuevo = z.object({
  nombre: z.string().trim().min(3, 'Escribe el nombre completo'),
  email: z.string().trim().toLowerCase().email('Correo inválido'),
  rol: z.enum(['ADMIN', 'COACH', 'ASESOR']),
  coachId: z.string().optional(),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres'),
});

export interface EstadoUsuario {
  error?: string;
  ok?: string;
}

export async function crearUsuario(
  _previo: EstadoUsuario,
  datos: FormData,
): Promise<EstadoUsuario> {
  const sesion = await soloAdmin();

  const leido = Nuevo.safeParse(Object.fromEntries(datos));
  if (!leido.success) return { error: leido.error.issues[0].message };
  const d = leido.data;

  const repetido = await prisma.usuario.findUnique({ where: { email: d.email } });
  if (repetido) return { error: 'Ya existe un usuario con ese correo' };

  // Solo los asesores cuelgan de un coach.
  const coachId = d.rol === 'ASESOR' && d.coachId ? d.coachId : null;

  const usuario = await prisma.usuario.create({
    data: {
      nombre: d.nombre,
      email: d.email,
      rol: d.rol,
      coachId,
      passwordHash: await bcrypt.hash(d.password, 10),
    },
  });

  await prisma.auditoria.create({
    data: {
      usuarioId: sesion.id,
      accion: 'USUARIO_CREADO',
      entidad: 'Usuario',
      entidadId: usuario.id,
      detalle: `${d.email} como ${d.rol}`,
    },
  });

  revalidatePath('/usuarios');
  return { ok: `Usuario ${d.email} creado` };
}

export async function alternarActivo(datos: FormData): Promise<void> {
  const sesion = await soloAdmin();
  const id = String(datos.get('usuarioId') ?? '');

  const usuario = await prisma.usuario.findUnique({ where: { id } });
  if (!usuario) return;
  // Que nadie se deje a sí mismo fuera del sistema.
  if (usuario.id === sesion.id) return;

  await prisma.usuario.update({ where: { id }, data: { activo: !usuario.activo } });
  await prisma.auditoria.create({
    data: {
      usuarioId: sesion.id,
      accion: usuario.activo ? 'USUARIO_DESACTIVADO' : 'USUARIO_ACTIVADO',
      entidad: 'Usuario',
      entidadId: id,
    },
  });

  revalidatePath('/usuarios');
}

const Clave = z.object({
  actual: z.string().min(1, 'Escribe tu contraseña actual'),
  nueva: z.string().min(8, 'La nueva contraseña debe tener al menos 8 caracteres'),
});

export async function cambiarMiClave(
  _previo: EstadoUsuario,
  datos: FormData,
): Promise<EstadoUsuario> {
  const sesion = await exigirSesion();

  const leido = Clave.safeParse(Object.fromEntries(datos));
  if (!leido.success) return { error: leido.error.issues[0].message };

  const usuario = await prisma.usuario.findUnique({ where: { id: sesion.id } });
  if (!usuario) return { error: 'Sesión inválida' };

  const valida = await bcrypt.compare(leido.data.actual, usuario.passwordHash);
  if (!valida) return { error: 'La contraseña actual no es correcta' };

  await prisma.usuario.update({
    where: { id: sesion.id },
    data: { passwordHash: await bcrypt.hash(leido.data.nueva, 10) },
  });

  return { ok: 'Contraseña actualizada' };
}
