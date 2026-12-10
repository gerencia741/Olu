import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { conEmpresa, type Tx } from './db.ts';
import { leerSesion } from './sesion.ts';
import { equipoDe } from '@/nucleo/equipo.ts';
import { esAlcance, esPermiso, permisosDisponibles, type Alcance, type Permiso } from '@/nucleo/permisos.ts';
import { modulosValidos, type Modulo } from '@/modulos/registro.ts';

/** Quien hace el pedido, en que empresa y con que permisos. */
export interface Contexto {
  usuarioId: string;
  empresaId: string;
  membresiaId: string;
  nombre: string;
  empresa: { nombre: string; moneda: string; industria: string; zonaHoraria: string; modulos: Modulo[] };
  rol: { nombre: string; alcance: Alcance; permisos: Permiso[] };
}

/** Se resuelve una vez por pedido aunque lo llamen el layout y la pagina. */
export const exigirContexto = cache(async (): Promise<Contexto> => {
  const sesion = await leerSesion();
  if (!sesion) redirect('/login');

  const m = await conEmpresa(sesion, (tx) =>
    tx.membresia.findFirst({
      where: { usuarioId: sesion.usuarioId, empresaId: sesion.empresaId, activo: true },
      select: {
        id: true,
        usuario: { select: { nombre: true, activo: true } },
        empresa: { select: { nombre: true, moneda: true, industria: true, zonaHoraria: true, modulos: true } },
        rol: { select: { nombre: true, alcance: true, permisos: true } },
      },
    }),
  );
  // Membresia desactivada o borrada: la sesion deja de valer.
  if (!m || !m.usuario.activo) redirect('/login?salir=1');
  const modulos = modulosValidos(m.empresa.modulos);
  const disponibles = permisosDisponibles(modulos);

  return {
    usuarioId: sesion.usuarioId,
    empresaId: sesion.empresaId,
    membresiaId: m.id,
    nombre: m.usuario.nombre,
    empresa: { ...m.empresa, modulos },
    rol: {
      nombre: m.rol.nombre,
      alcance: esAlcance(m.rol.alcance) ? m.rol.alcance : 'PROPIO',
      // Un permiso de un módulo apagado deja de valer aunque siga en el rol.
      permisos: m.rol.permisos.filter((p): p is Permiso => esPermiso(p) && disponibles.includes(p)),
    },
  };
});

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
