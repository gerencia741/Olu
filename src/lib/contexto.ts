import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { conEmpresa, type Tx } from './db.ts';
import { leerSesion } from './sesion.ts';
import { equipoDe } from '@/nucleo/equipo.ts';
import { esAlcance, esPermiso, permisosDisponibles, type Alcance, type Permiso } from '@/nucleo/permisos.ts';
import { modulosValidos, type Modulo } from '@/modulos/registro.ts';
import { estadoEfectivo, type EstadoEfectivo, type ReglasPlan } from '@/plataforma/planes.ts';
import { sesionAnteriorAlCambio } from '@/nucleo/tokens.ts';

/** Quien hace el pedido, en que empresa y con que permisos. */
export interface Contexto {
  usuarioId: string;
  empresaId: string;
  membresiaId: string;
  nombre: string;
  /** Confirmó su correo con el enlace que se le envió al alta. */
  correoVerificado: boolean;
  empresa: { nombre: string; moneda: string; industria: string; zonaHoraria: string; modulos: Modulo[] };
  rol: { nombre: string; alcance: Alcance; permisos: Permiso[] };
  /** Plan contratado y si hoy se puede usar el CRM. */
  suscripcion: EstadoEfectivo & { plan: ReglasPlan };
}

/**
 * Se resuelve una vez por pedido aunque lo llamen el layout y la pagina. No
 * mira si la cuenta esta al dia: eso lo hace exigirContexto. Solo lo usan el
 * layout del panel y la pagina de suscripcion, que deben abrir aunque no lo este.
 */
export const cargarContexto = cache(async (): Promise<Contexto> => {
  const sesion = await leerSesion();
  if (!sesion) redirect('/login');

  const m = await conEmpresa(sesion, (tx) =>
    tx.membresia.findFirst({
      where: { usuarioId: sesion.usuarioId, empresaId: sesion.empresaId, activo: true },
      select: {
        id: true,
        usuario: { select: { nombre: true, activo: true, correoVerificadoEn: true, claveCambiadaEn: true } },
        rol: { select: { nombre: true, alcance: true, permisos: true } },
        empresa: {
          select: {
            nombre: true, moneda: true, industria: true, zonaHoraria: true, modulos: true,
            suscripcion: { include: { plan: true } },
          },
        },
      },
    }),
  );
  // Membresia desactivada o borrada: la sesion deja de valer.
  if (!m || !m.usuario.activo) redirect('/login?salir=1');
  // Cambió la clave después de abrir esta sesión: hay que volver a entrar.
  if (sesionAnteriorAlCambio(sesion.emitida, m.usuario.claveCambiadaEn)) redirect('/login?salir=1');
  const s = m.empresa.suscripcion;
  const suscripcion = {
    ...estadoEfectivo(
      s && { estado: s.estado, pruebaHasta: s.pruebaHasta, periodoHasta: s.periodoHasta, cancelaAlFinal: s.cancelaAlFinal, conStripe: !!s.stripeSuscripcionId },
      new Date(),
    ),
    plan: s
      ? { codigo: s.plan.codigo, nombre: s.plan.nombre, precioUsuario: s.plan.precioUsuario, maxUsuarios: s.plan.maxUsuarios, automatizaciones: s.plan.automatizaciones, modulos: s.plan.modulos }
      : { codigo: '', nombre: 'Sin plan', precioUsuario: 0, maxUsuarios: 0, automatizaciones: false, modulos: false },
  };
  // Un módulo encendido no vale si el plan no incluye módulos.
  const modulos = suscripcion.plan.modulos ? modulosValidos(m.empresa.modulos) : [];
  const disponibles = permisosDisponibles(modulos);

  return {
    usuarioId: sesion.usuarioId,
    empresaId: sesion.empresaId,
    membresiaId: m.id,
    nombre: m.usuario.nombre,
    correoVerificado: !!m.usuario.correoVerificadoEn,
    empresa: { nombre: m.empresa.nombre, moneda: m.empresa.moneda, industria: m.empresa.industria, zonaHoraria: m.empresa.zonaHoraria, modulos },
    rol: {
      nombre: m.rol.nombre,
      alcance: esAlcance(m.rol.alcance) ? m.rol.alcance : 'PROPIO',
      // Un permiso de un módulo apagado deja de valer aunque siga en el rol.
      permisos: m.rol.permisos.filter((p): p is Permiso => esPermiso(p) && disponibles.includes(p)),
    },
    suscripcion,
  };
});

/** Para todo lo demas: si la cuenta no esta al dia, solo se puede ir a pagar. */
export async function exigirContexto(): Promise<Contexto> {
  const ctx = await cargarContexto();
  if (ctx.suscripcion.bloqueada) redirect('/suscripcion');
  return ctx;
}

/** ¿El plan incluye automatizaciones? */
export function tieneAutomatizaciones(ctx: Contexto): boolean {
  return ctx.suscripcion.plan.automatizaciones;
}

export function puede(ctx: Contexto, permiso: Permiso): boolean {
  return ctx.rol.permisos.includes(permiso);
}

/** ¿La empresa tiene encendido este módulo? */
export function tieneModulo(ctx: Contexto, modulo: Modulo): boolean {
  return ctx.empresa.modulos.includes(modulo);
}

/** Para las páginas de un módulo: si está apagado, como si no existieran. */
export async function exigirModulo(modulo: Modulo): Promise<Contexto> {
  const ctx = await exigirContexto();
  if (!tieneModulo(ctx, modulo)) notFound();
  return ctx;
}

export async function exigirPermiso(permiso: Permiso): Promise<Contexto> {
  const ctx = await exigirContexto();
  if (!puede(ctx, permiso)) redirect('/');
  return ctx;
}

/** Atajo: trabajo dentro de la empresa del contexto. */
export function enEmpresa<T>(ctx: Contexto, trabajo: (tx: Tx) => Promise<T>): Promise<T> {
  return conEmpresa(ctx, trabajo);
}

/**
 * Filtro por responsable segun el alcance del rol. Va en TODA consulta de
 * contactos y oportunidades.
 */
export async function filtroResponsable(
  ctx: Contexto,
  tx: Tx,
): Promise<{ propietarioId?: string | { in: string[] } }> {
  if (ctx.rol.alcance === 'TODO') return {};
  if (ctx.rol.alcance === 'PROPIO') return { propietarioId: ctx.membresiaId };
  return { propietarioId: { in: await miEquipo(ctx, tx) } };
}

async function miEquipo(ctx: Contexto, tx: Tx): Promise<string[]> {
  const todos = await tx.membresia.findMany({ select: { id: true, supervisorId: true } });
  return [...equipoDe(todos, ctx.membresiaId)];
}

/** Puede tocar este registro segun su responsable. */
export async function alcanzaA(ctx: Contexto, tx: Tx, propietarioId: string | null): Promise<boolean> {
  if (ctx.rol.alcance === 'TODO') return true;
  if (!propietarioId) return false;
  if (ctx.rol.alcance === 'PROPIO') return propietarioId === ctx.membresiaId;
  return (await miEquipo(ctx, tx)).includes(propietarioId);
}
