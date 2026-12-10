'use server';
import bcrypt from 'bcryptjs';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { comoSistema } from '@/lib/db.ts';
import { cerrarSesion, crearSesion, leerSesion } from '@/lib/sesion.ts';
import { Limitador } from '@/captura/antispam.ts';
import { ipDelPedido } from '@/lib/datos/publico.ts';

// Contra quien prueba claves: por correo (aunque cambie de IP) y por IP (aunque
// cambie de correo). En memoria: con varios servidores, cada uno lleva su cuenta.
const intentosPorCorreo = new Limitador(8, 15 * 60_000);
const intentosPorIp = new Limitador(30, 15 * 60_000);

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
  const ahora = Date.now();
  const porCorreo = intentosPorCorreo.permitir(leido.data.email, ahora);
  const porIp = intentosPorIp.permitir(await ipDelPedido(), ahora);
  if (!porCorreo || !porIp) return { error: 'Demasiados intentos. Espera 15 minutos o recupera tu contraseña.' };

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
