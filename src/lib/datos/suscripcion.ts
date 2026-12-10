import 'server-only';
import type Stripe from 'stripe';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { puede, enEmpresa, type Contexto } from '../contexto.ts';
import { cobroConfigurado, stripe, urlBase } from '../stripe.ts';
import {
  estadoDesdeStripe,
  estadoEfectivo,
  estadoTrasStripe,
  limiteUsuarios,
  precioMensual,
} from '@/plataforma/planes.ts';

// La suscripción de cada empresa. La empresa solo la LEE (RLS + GRANT SELECT);
// todo cambio pasa por aquí, como sistema, y por razones que controla el
// servidor: el alta, Stripe (webhook firmado) o la consola de la plataforma.

type Resultado = { url: string } | { error: string };

function contarActivos(tx: Tx) {
  return tx.membresia.count({ where: { activo: true, usuario: { activo: true } } });
}

/** Lo que muestra la página de plan y pago. */
export async function resumenSuscripcion(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [s, activos, planes] = await Promise.all([
      tx.suscripcion.findFirst({ include: { plan: true } }),
      contarActivos(tx),
      tx.plan.findMany({ where: { publico: true }, orderBy: { orden: 'asc' } }),
    ]);
    return {
      activos,
      planActual: s?.plan.codigo ?? null,
      periodoHasta: s?.periodoHasta ?? null,
      pruebaHasta: s?.pruebaHasta ?? null,
      conStripe: !!s?.stripeSuscripcionId && s.estado !== 'CANCELADA',
      conCliente: !!s?.stripeClienteId,
      cobro: cobroConfigurado(),
      planes: planes.map((p) => ({
        codigo: p.codigo,
        nombre: p.nombre,
        descripcion: p.descripcion,
        precioUsuario: p.precioUsuario,
        maxUsuarios: p.maxUsuarios,
        automatizaciones: p.automatizaciones,
        modulos: p.modulos,
        pagable: !!p.stripePriceId,
        mensual: precioMensual(p, activos),
        // Bajar a un plan con menos usuarios de los que hay no se permite.
        noAlcanza: p.maxUsuarios != null && activos > p.maxUsuarios,
      })),
    };
  });
}

/**
 * Elige un plan: si ya paga con Stripe, cambia el precio de su suscripción
 * (Stripe prorratea); si no, abre Stripe Checkout. Devuelve a dónde ir.
 */
export async function elegirPlan(ctx: Contexto, codigo: string): Promise<Resultado> {
  if (!puede(ctx, 'FACTURACION')) return { error: 'No tienes permiso para cambiar el plan.' };
  if (!ctx.correoVerificado) return { error: 'Antes de pagar, confirma tu correo con el enlace que te enviamos.' };
  const s = stripe();
  if (!s) return { error: 'El cobro en línea todavía no está configurado. Escríbenos para activar tu plan.' };

  const datos = await enEmpresa(ctx, async (tx) => ({
    plan: await tx.plan.findFirst({ where: { codigo, publico: true } }),
    sus: await tx.suscripcion.findFirst(),
    activos: await contarActivos(tx),
    email: (await tx.usuario.findUnique({ where: { id: ctx.usuarioId }, select: { email: true } }))?.email,
  }));
  if (!datos.plan || !datos.sus) return { error: 'Ese plan no existe.' };
  if (!datos.plan.stripePriceId) return { error: `El plan ${datos.plan.nombre} todavía no tiene precio en Stripe.` };
  const tope = datos.plan.maxUsuarios != null && datos.activos > datos.plan.maxUsuarios;
  if (tope) return { error: `Tienes ${datos.activos} usuarios activos y el plan ${datos.plan.nombre} permite ${datos.plan.maxUsuarios}. Desactiva usuarios primero.` };

  const base = await urlBase();
  const empresaId = ctx.empresaId;

  // Ya paga: se cambia el precio de la suscripción que tiene.
  if (datos.sus.stripeSuscripcionId && datos.sus.estado !== 'CANCELADA') {
    const actual = await s.subscriptions.retrieve(datos.sus.stripeSuscripcionId);
    const item = actual.items.data[0];
    if (actual.status !== 'canceled' && item) {
      const nueva = await s.subscriptions.update(actual.id, {
        items: [{ id: item.id, price: datos.plan.stripePriceId, quantity: Math.max(1, datos.activos) }],
        proration_behavior: 'create_prorations',
        cancel_at_period_end: false,
        metadata: { empresaId },
      });
      await sincronizarSuscripcion(nueva, empresaId);
      return { url: `${base}/suscripcion?cambio=ok` };
    }
  }

  // Primera vez (o volvió después de cancelar): Stripe Checkout.
  let clienteId = datos.sus.stripeClienteId;
  if (!clienteId) {
    const c = await s.customers.create({ email: datos.email, name: ctx.empresa.nombre, metadata: { empresaId } });
    clienteId = c.id;
    await comoSistema((tx) => tx.suscripcion.update({ where: { empresaId }, data: { stripeClienteId: clienteId } }));
  }
  // Lo que quede de la prueba se respeta (Stripe exige al menos 48 h).
  const finPrueba = datos.sus.estado === 'PRUEBA' ? datos.sus.pruebaHasta?.getTime() ?? 0 : 0;
  const respetarPrueba = finPrueba > Date.now() + 49 * 3_600_000;
  const sesion = await s.checkout.sessions.create({
    mode: 'subscription',
    customer: clienteId,
    client_reference_id: empresaId,
    line_items: [{ price: datos.plan.stripePriceId, quantity: Math.max(1, datos.activos) }],
    subscription_data: {
      metadata: { empresaId },
      ...(respetarPrueba ? { trial_end: Math.floor(finPrueba / 1000) } : {}),
    },
    allow_promotion_codes: true,
    success_url: `${base}/suscripcion?pago=ok`,
    cancel_url: `${base}/suscripcion`,
  });
  if (!sesion.url) return { error: 'Stripe no devolvió la página de pago. Inténtalo otra vez.' };
  return { url: sesion.url };
}

/** Portal de Stripe: tarjeta, facturas y cancelación. */
export async function abrirPortal(ctx: Contexto): Promise<Resultado> {
  if (!puede(ctx, 'FACTURACION')) return { error: 'No tienes permiso para ver los pagos.' };
  const s = stripe();
  if (!s) return { error: 'El cobro en línea todavía no está configurado.' };
  const sus = await enEmpresa(ctx, (tx) => tx.suscripcion.findFirst());
  if (!sus?.stripeClienteId) return { error: 'Todavía no hay una forma de pago registrada.' };
  const p = await s.billingPortal.sessions.create({ customer: sus.stripeClienteId, return_url: `${await urlBase()}/suscripcion` });
  return { url: p.url };
}

// --- Lo que llega de Stripe ----------------------------------------------------

/**
 * Copia a la base lo que Stripe dice de una suscripción. Se puede llamar las
 * veces que sea: siempre deja lo mismo. La empresa sale de la metadata que puso
 * este servidor al crearla, o de los ids ya guardados.
 */
export async function sincronizarSuscripcion(sub: Stripe.Subscription, empresaSugerida?: string | null): Promise<boolean> {
  const clienteId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  const item = sub.items.data[0];
  return comoSistema(async (tx) => {
    const actual =
      (await tx.suscripcion.findUnique({ where: { stripeSuscripcionId: sub.id } })) ??
      (await tx.suscripcion.findUnique({ where: { stripeClienteId: clienteId } })) ??
      (sub.metadata?.empresaId || empresaSugerida
        ? await tx.suscripcion.findUnique({ where: { empresaId: (sub.metadata?.empresaId || empresaSugerida)! } })
        : null);
    if (!actual) {
      console.warn('[stripe] suscripción sin empresa conocida', sub.id);
      return false;
    }
    // Una suscripción vieja y cancelada no pisa a la vigente.
    if (actual.stripeSuscripcionId && actual.stripeSuscripcionId !== sub.id && sub.status === 'canceled') return true;

    const plan = item ? await tx.plan.findFirst({ where: { stripePriceId: item.price.id } }) : null;
    const nuevo = estadoTrasStripe(actual.estado, estadoDesdeStripe(sub.status));
    await tx.suscripcion.update({
      where: { id: actual.id },
      data: {
        estado: nuevo,
        ...(plan ? { planId: plan.id } : {}),
        stripeClienteId: clienteId,
        stripeSuscripcionId: sub.id,
        pruebaHasta: sub.trial_end ? new Date(sub.trial_end * 1000) : actual.pruebaHasta,
        periodoHasta: item ? new Date(item.current_period_end * 1000) : actual.periodoHasta,
        cancelaAlFinal: sub.cancel_at_period_end,
        usuariosFacturados: item?.quantity ?? actual.usuariosFacturados,
      },
    });
    if (nuevo !== actual.estado || (plan && plan.id !== actual.planId)) {
      await tx.auditoria.create({
        data: {
          empresaId: actual.empresaId,
          accion: 'SUSCRIPCION_STRIPE',
          entidad: 'Suscripcion',
          entidadId: actual.id,
          detalle: `${actual.estado} → ${nuevo}${plan ? ` · ${plan.codigo}` : ''} (${sub.status})`,
        },
      });
    }
    return true;
  });
}

/** Atiende un evento ya verificado. Devuelve false si ya se había procesado. */
export async function procesarEventoStripe(evento: Stripe.Event): Promise<boolean> {
  const ya = await comoSistema((tx) => tx.eventoStripe.findUnique({ where: { id: evento.id } }));
  if (ya) return false;
  const s = stripe();
  if (!s) throw new Error('STRIPE_SECRET_KEY no configurada');

  // Se vuelve a pedir la suscripción a Stripe en vez de confiar en el orden en
  // que llegan los eventos: así el último en llegar deja el estado real.
  switch (evento.type) {
    case 'checkout.session.completed': {
      const sesion = evento.data.object;
      if (sesion.mode === 'subscription' && sesion.subscription) {
        const id = typeof sesion.subscription === 'string' ? sesion.subscription : sesion.subscription.id;
        await sincronizarSuscripcion(await s.subscriptions.retrieve(id), sesion.client_reference_id);
      }
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted':
    case 'customer.subscription.paused':
    case 'customer.subscription.resumed': {
      const sub = evento.data.object;
      const fresca = await s.subscriptions.retrieve(sub.id).catch(() => sub);
      await sincronizarSuscripcion(fresca);
      break;
    }
    default:
      break; // El resto no cambia nada aquí.
  }
  await comoSistema((tx) => tx.eventoStripe.create({ data: { id: evento.id, tipo: evento.type } })).catch(() => undefined);
  return true;
}

// --- Usuarios -------------------------------------------------------------------

/** ¿Cabe un usuario activo más en el plan? null si sí; si no, el motivo. */
export async function topeDeUsuarios(ctx: Contexto, tx: Tx): Promise<string | null> {
  return limiteUsuarios(ctx.suscripcion.plan, await contarActivos(tx));
}

/**
 * Después de sumar o quitar gente: Stripe cobra por usuario activo, así que se
 * le avisa la nueva cantidad. Si falla no se deshace nada: el webhook y la
 * próxima vez lo vuelven a intentar.
 */
export async function ajustarUsuariosFacturados(empresaId: string): Promise<void> {
  try {
    const { sus, activos } = await comoEmpresa(empresaId, async (tx) => ({
      sus: await tx.suscripcion.findFirst(),
      activos: await contarActivos(tx),
    }));
    if (!sus) return;
    const s = stripe();
    if (s && sus.stripeSuscripcionId && sus.estado !== 'CANCELADA' && activos !== sus.usuariosFacturados) {
      const sub = await s.subscriptions.retrieve(sus.stripeSuscripcionId);
      const item = sub.items.data[0];
      if (item && sub.status !== 'canceled' && item.quantity !== Math.max(1, activos)) {
        await s.subscriptionItems.update(item.id, { quantity: Math.max(1, activos), proration_behavior: 'create_prorations' });
      }
    }
    await comoSistema((tx) => tx.suscripcion.update({ where: { id: sus.id }, data: { usuariosFacturados: activos } }));
  } catch (e) {
    console.error('[stripe] no se pudo ajustar la cantidad de usuarios', e);
  }
}

/** ¿Esta empresa está al día? Para lo que llega de afuera (formularios, automatizaciones). */
export async function empresaAlDia(tx: Tx): Promise<{ alDia: boolean; automatizaciones: boolean }> {
  const s = await tx.suscripcion.findFirst({ include: { plan: true } });
  const e = estadoEfectivo(
    s && { estado: s.estado, pruebaHasta: s.pruebaHasta, periodoHasta: s.periodoHasta, cancelaAlFinal: s.cancelaAlFinal, conStripe: !!s.stripeSuscripcionId },
    new Date(),
  );
  return { alDia: !e.bloqueada, automatizaciones: !e.bloqueada && !!s?.plan.automatizaciones };
}

/** Planes que se ofrecen en /precios y en el alta. El catálogo no es de nadie. */
export async function planesPublicos() {
  const planes = await comoSistema((tx) => tx.plan.findMany({ where: { publico: true }, orderBy: { orden: 'asc' } }));
  return planes.map((p) => ({
    codigo: p.codigo,
    nombre: p.nombre,
    descripcion: p.descripcion,
    precioUsuario: p.precioUsuario,
    maxUsuarios: p.maxUsuarios,
    automatizaciones: p.automatizaciones,
    modulos: p.modulos,
  }));
}
