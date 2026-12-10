import 'server-only';
import { cache } from 'react';
import { notFound, redirect } from 'next/navigation';
import { comoSistema } from '../db.ts';
import { leerSesion } from '../sesion.ts';
import {
  esAdminPlataforma,
  esEstado,
  estadoEfectivo,
  precioMensual,
  type EstadoSuscripcion,
} from '@/plataforma/planes.ts';

// Consola de quien vende olú. Cruza empresas a propósito (para eso existe), así
// que corre como sistema; la puerta es exigirAdminPlataforma: sesión válida y
// correo en la variable ADMIN_PLATAFORMA. A cualquier otro le responde 404.

export interface AdminPlataforma {
  usuarioId: string;
  email: string;
  nombre: string;
}

export const exigirAdminPlataforma = cache(async (): Promise<AdminPlataforma> => {
  const sesion = await leerSesion();
  if (!sesion) redirect('/login');
  const u = await comoSistema((tx) =>
    tx.usuario.findUnique({ where: { id: sesion.usuarioId }, select: { id: true, email: true, nombre: true, activo: true } }),
  );
  if (!u?.activo || !esAdminPlataforma(u.email, process.env.ADMIN_PLATAFORMA)) notFound();
  return { usuarioId: u.id, email: u.email, nombre: u.nombre };
});

type Resultado = { error?: string; ok?: string };

const ahora = () => new Date();
const efectivo = (s: { estado: string; pruebaHasta: Date | null; periodoHasta: Date | null; cancelaAlFinal: boolean; stripeSuscripcionId: string | null } | null) =>
  estadoEfectivo(s && { ...s, conStripe: !!s.stripeSuscripcionId }, ahora());

/** Todas las empresas con su plan, su estado real y lo que pagan al mes. */
export async function resumenPlataforma(_admin: AdminPlataforma) {
  const empresas = await comoSistema((tx) =>
    tx.empresa.findMany({
      orderBy: { creadoEn: 'desc' },
      select: {
        id: true,
        nombre: true,
        industria: true,
        creadoEn: true,
        suscripcion: { include: { plan: true } },
        _count: { select: { membresias: { where: { activo: true } } } },
      },
    }),
  );
  const filas = empresas.map((e) => {
    const s = e.suscripcion;
    const ef = efectivo(s);
    const activos = e._count.membresias;
    const paga = !ef.bloqueada && (ef.estado === 'ACTIVA' || ef.estado === 'PAGO_PENDIENTE');
    return {
      id: e.id,
      nombre: e.nombre,
      industria: e.industria,
      creadoEn: e.creadoEn,
      plan: s?.plan.nombre ?? '—',
      estado: ef.estado,
      bloqueada: ef.bloqueada,
      diasPrueba: ef.diasPrueba,
      activos,
      conStripe: !!s?.stripeSuscripcionId,
      mensual: paga && s ? precioMensual(s.plan, activos) : 0,
    };
  });
  return {
    filas,
    totales: {
      empresas: filas.length,
      pagando: filas.filter((f) => f.mensual > 0).length,
      enPrueba: filas.filter((f) => f.estado === 'PRUEBA' && !f.bloqueada).length,
      bloqueadas: filas.filter((f) => f.bloqueada).length,
      mensual: filas.reduce((t, f) => t + f.mensual, 0),
    },
  };
}

export async function empresaPlataforma(_admin: AdminPlataforma, id: string) {
  const e = await comoSistema((tx) =>
    tx.empresa.findUnique({
      where: { id },
      select: {
        id: true,
        nombre: true,
        slug: true,
        industria: true,
        creadoEn: true,
        suscripcion: { include: { plan: true } },
        membresias: {
          orderBy: { creadoEn: 'asc' },
          select: { id: true, activo: true, rol: { select: { nombre: true } }, usuario: { select: { nombre: true, email: true } } },
        },
        auditoria: {
          where: { entidad: 'Suscripcion' },
          orderBy: { creadoEn: 'desc' },
          take: 20,
          select: { id: true, accion: true, detalle: true, creadoEn: true },
        },
      },
    }),
  );
  if (!e) return null;
  return { ...e, efectivo: efectivo(e.suscripcion), planes: await comoSistema((tx) => tx.plan.findMany({ orderBy: { orden: 'asc' } })) };
}

function fechaDe(valor: FormDataEntryValue | null): Date | null | 'mala' {
  const v = String(valor ?? '').trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'mala';
  const d = new Date(`${v}T23:59:59Z`);
  return Number.isNaN(d.getTime()) ? 'mala' : d;
}

/**
 * Ajuste a mano: activar un pago por transferencia, extender una prueba,
 * suspender o dar cortesía. Queda en la auditoría de la empresa.
 */
export async function ajustarSuscripcion(admin: AdminPlataforma, empresaId: string, datos: FormData): Promise<Resultado> {
  const estado = String(datos.get('estado') ?? '');
  const planCodigo = String(datos.get('plan') ?? '');
  const pruebaHasta = fechaDe(datos.get('pruebaHasta'));
  const periodoHasta = fechaDe(datos.get('periodoHasta'));
  const nota = String(datos.get('nota') ?? '').trim().slice(0, 500) || null;
  if (!esEstado(estado)) return { error: 'Estado inválido' };
  if (pruebaHasta === 'mala' || periodoHasta === 'mala') return { error: 'Fecha inválida' };
  if (estado === 'PRUEBA' && !pruebaHasta) return { error: 'Una prueba necesita fecha de fin.' };

  return comoSistema(async (tx) => {
    const [s, plan] = await Promise.all([
      tx.suscripcion.findUnique({ where: { empresaId }, include: { plan: true } }),
      tx.plan.findUnique({ where: { codigo: planCodigo } }),
    ]);
    if (!s) return { error: 'La empresa no tiene suscripción.' };
    if (!plan) return { error: 'Plan inválido' };
    await tx.suscripcion.update({
      where: { id: s.id },
      data: { estado: estado as EstadoSuscripcion, planId: plan.id, pruebaHasta, periodoHasta, nota },
    });
    const cambios = [
      s.estado !== estado && `${s.estado} → ${estado}`,
      s.plan.codigo !== plan.codigo && `${s.plan.codigo} → ${plan.codigo}`,
      String(s.pruebaHasta?.toISOString().slice(0, 10) ?? '') !== String(pruebaHasta?.toISOString().slice(0, 10) ?? '') &&
        `prueba hasta ${pruebaHasta?.toISOString().slice(0, 10) ?? '—'}`,
      String(s.periodoHasta?.toISOString().slice(0, 10) ?? '') !== String(periodoHasta?.toISOString().slice(0, 10) ?? '') &&
        `pagado hasta ${periodoHasta?.toISOString().slice(0, 10) ?? '—'}`,
    ].filter(Boolean);
    await tx.auditoria.create({
      data: {
        empresaId,
        accion: 'SUSCRIPCION_CONSOLA',
        entidad: 'Suscripcion',
        entidadId: s.id,
        detalle: `${cambios.join(' · ') || 'sin cambios'} (por ${admin.email})${nota ? ` — ${nota}` : ''}`,
      },
    });
    const aviso = s.stripeSuscripcionId && s.plan.codigo !== plan.codigo ? ' Ojo: el precio en Stripe no cambió; cámbialo allá o desde la página Plan y pago.' : '';
    return { ok: `Guardado.${aviso}` };
  });
}

// --- Planes -----------------------------------------------------------------------

export async function planesPlataforma(_admin: AdminPlataforma) {
  return comoSistema((tx) =>
    tx.plan.findMany({ orderBy: { orden: 'asc' }, include: { _count: { select: { suscripciones: true } } } }),
  );
}

export async function guardarPlan(_admin: AdminPlataforma, id: string, datos: FormData): Promise<Resultado> {
  const nombre = String(datos.get('nombre') ?? '').trim();
  const descripcion = String(datos.get('descripcion') ?? '').trim().slice(0, 300);
  const precio = Number(String(datos.get('precio') ?? '').replace(',', '.'));
  const maxTexto = String(datos.get('maxUsuarios') ?? '').trim();
  const maxUsuarios = maxTexto ? Number(maxTexto) : null;
  const stripePriceId = String(datos.get('stripePriceId') ?? '').trim() || null;
  if (nombre.length < 2) return { error: 'Ponle nombre al plan.' };
  if (!Number.isFinite(precio) || precio < 0 || precio > 10_000) return { error: 'Precio inválido' };
  if (maxUsuarios !== null && (!Number.isInteger(maxUsuarios) || maxUsuarios < 1)) return { error: 'El tope de usuarios debe ser un número entero, o vacío.' };
  if (stripePriceId && !/^price_[A-Za-z0-9]+$/.test(stripePriceId)) return { error: 'El precio de Stripe empieza con price_' };

  return comoSistema(async (tx) => {
    const otro = stripePriceId ? await tx.plan.findFirst({ where: { stripePriceId, id: { not: id } } }) : null;
    if (otro) return { error: `Ese precio de Stripe ya es del plan ${otro.nombre}.` };
    const r = await tx.plan.updateMany({
      where: { id },
      data: {
        nombre,
        descripcion,
        precioUsuario: Math.round(precio * 100),
        maxUsuarios,
        automatizaciones: datos.get('automatizaciones') === 'si',
        modulos: datos.get('modulos') === 'si',
        stripePriceId,
        publico: datos.get('publico') === 'si',
      },
    });
    return r.count
      ? { ok: 'Plan guardado. Lo que cobra Stripe es el precio price_…: si cambiaste el monto, crea un precio nuevo en Stripe y pega aquí su id.' }
      : { error: 'El plan no existe.' };
  });
}
