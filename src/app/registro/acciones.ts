'use server';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { comoSistema } from '@/lib/db.ts';
import { crearEmpresa } from '@/lib/alta.ts';
import { crearSesion } from '@/lib/sesion.ts';
import { revisarEnvio } from '@/lib/datos/publico.ts';
import { enviarVerificacion } from '@/lib/datos/acceso.ts';
import { PLANTILLAS } from '@/nucleo/plantillas.ts';
import { slugDesdeNombre } from '@/plataforma/planes.ts';

export interface EstadoRegistro {
  error?: string;
}

const Entrada = z.object({
  empresa: z.string().trim().min(2, 'Escribe el nombre de tu empresa').max(80, 'El nombre de la empresa es muy largo'),
  industria: z.string().refine((v) => PLANTILLAS.some((p) => p.industria === v), 'Elige a qué se dedica tu empresa'),
  nombre: z.string().trim().min(3, 'Escribe tu nombre completo').max(120),
  email: z.string().trim().toLowerCase().email('Revisa el correo: parece incompleto').max(200),
  password: z.string().min(8, 'La contraseña debe tener al menos 8 caracteres').max(200),
  plan: z.string().trim(),
});

/** Abre una empresa nueva con su prueba gratis y deja a la persona adentro. */
export async function registrar(_previo: EstadoRegistro, datos: FormData): Promise<EstadoRegistro> {
  const filtro = await revisarEnvio(datos, 'registro');
  if (filtro && 'error' in filtro) return filtro;
  if (filtro) return { error: 'No se pudo crear la cuenta. Recarga la página e inténtalo otra vez.' };

  const leido = Entrada.safeParse(Object.fromEntries(['empresa', 'industria', 'nombre', 'email', 'password', 'plan'].map((k) => [k, String(datos.get(k) ?? '')])));
  if (!leido.success) return { error: leido.error.issues[0].message };
  const d = leido.data;

  const previo = await comoSistema(async (tx) => ({
    usuario: await tx.usuario.findUnique({ where: { email: d.email }, select: { id: true } }),
    plan: await tx.plan.findFirst({ where: { codigo: d.plan, publico: true }, select: { codigo: true } }),
  }));
  if (previo.usuario) {
    return { error: 'Ese correo ya tiene una cuenta en olú. Entra con él; si quieres abrir otra empresa, escríbenos.' };
  }

  // Dirección única para sus formularios y páginas públicas.
  const base = slugDesdeNombre(d.empresa);
  let slug = base;
  for (let i = 2; await comoSistema((tx) => tx.empresa.findUnique({ where: { slug }, select: { id: true } })); i++) {
    slug = i < 20 ? `${base}-${i}` : `${base}-${Math.random().toString(36).slice(2, 7)}`;
  }

  let creada;
  try {
    creada = await crearEmpresa({
      nombre: d.empresa,
      slug,
      plantilla: PLANTILLAS.find((p) => p.industria === d.industria)!,
      admin: { email: d.email, nombre: d.nombre, password: d.password },
      suscripcion: previo.plan ? { planCodigo: previo.plan.codigo, estado: 'PRUEBA' } : undefined,
    });
  } catch (e) {
    // Dos altas a la vez con el mismo correo o la misma dirección.
    console.error('[registro]', e);
    return { error: 'No se pudo crear la cuenta. Inténtalo otra vez en un momento.' };
  }

  // Si el correo no sale, la cuenta igual queda creada: se puede reenviar desde el panel.
  await enviarVerificacion(creada.adminUsuarioId).catch((e) => console.error('[registro] verificación', e));
  await crearSesion({ usuarioId: creada.adminUsuarioId, empresaId: creada.empresaId });
  redirect('/?bienvenida=1');
}
