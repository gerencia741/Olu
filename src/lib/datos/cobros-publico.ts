import 'server-only';
import { randomBytes } from 'node:crypto';
import { comoEmpresa, comoSistema } from '../db.ts';
import { numero as aNumero } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { registrarPago, urlPublica } from './cobros.ts';
import { proveedoresActivos } from './proveedores-pago.ts';
import { confirmarPayphone, crearSesionStripe, leerPagoStripe, leerSesionStripe, prepararPayphone } from '../pasarelas.ts';
import { quitarTarjeta } from './cobros-recurrentes.ts';
import { dineroExacto } from '../formato.ts';
import { describir, esFrecuencia, FRECUENCIAS } from '@/cobros/recurrentes.ts';
import {
  centavos,
  leerLineas,
  montosPayphone,
  numeroVisible,
  saldo,
  sePuedePagar,
  sePuedeResponder,
  totales,
  type TipoDocumento,
} from '@/cobros/reglas.ts';

// Lo que ve y hace el cliente en el enlace /d/<token>, sin iniciar sesión.
// El token (24 bytes al azar) es la única llave: no se adivina.

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

async function buscar(token: string) {
  if (!TOKEN.test(token)) return null;
  return comoSistema((tx) => tx.documentoCobro.findUnique({ where: { token }, select: { id: true, empresaId: true } }));
}

export async function leerDocumentoPublico(token: string) {
  const ref = await buscar(token);
  if (!ref) return null;
  const d = await comoEmpresa(ref.empresaId, (tx) =>
    tx.documentoCobro.findUnique({
      where: { id: ref.id },
      include: {
        empresa: { select: { nombre: true, zonaHoraria: true } },
        contacto: { select: { nombres: true, apellidos: true } },
        pagos: { select: { monto: true, metodo: true, fecha: true }, orderBy: { fecha: 'asc' } },
        recurrente: { select: { frecuencia: true, diaInicio: true, estado: true, cobroAutomatico: true, tarjeta: true, stripeMetodo: true } },
      },
    }),
  );
  if (!d || d.estado === 'BORRADOR') return null;
  const tipo = d.tipo as TipoDocumento;
  const lineas = leerLineas(d.lineas);
  const calculo = totales(lineas);
  const falta = saldo(centavos(aNumero(d.total)), centavos(aNumero(d.pagado)));
  const pagable = sePuedePagar(tipo, d.estado) && falta > 0;
  const p = pagable ? await proveedoresActivos(d.empresaId) : null;
  return {
    tipo,
    numero: numeroVisible(tipo, d.numero),
    estado: d.estado,
    titulo: d.titulo,
    notas: d.notas,
    moneda: d.moneda,
    empresa: d.empresa.nombre,
    zona: d.empresa.zonaHoraria,
    cliente: `${d.contacto.nombres} ${d.contacto.apellidos}`.trim(),
    creadoEn: d.creadoEn,
    venceEn: d.venceEn,
    lineas,
    calculo,
    pagado: aNumero(d.pagado),
    falta,
    pagos: d.pagos.map((x) => ({ monto: aNumero(x.monto), metodo: x.metodo, fecha: x.fecha })),
    puedeResponder: sePuedeResponder(tipo, d.estado, d.venceEn, new Date()),
    recurrente:
      d.recurrente && esFrecuencia(d.recurrente.frecuencia)
        ? {
            cuando: describir(d.recurrente.frecuencia, d.recurrente.diaInicio),
            activo: d.recurrente.estado === 'ACTIVO' || d.recurrente.estado === 'PAUSADO',
            tarjeta: d.recurrente.stripeMetodo ? d.recurrente.tarjeta : null,
            // Pagar con tarjeta deja la tarjeta guardada para los próximos.
            guardaTarjeta: d.recurrente.cobroAutomatico && !d.recurrente.stripeMetodo && d.recurrente.estado === 'ACTIVO',
          }
        : null,
    formas: {
      stripe: !!p?.stripe,
      // PayPhone cobra solo en dólares.
      payphone: !!p?.payphone && d.moneda === 'USD',
      transferencia: p?.transferencia ?? null,
    },
  };
}

export type DocumentoPublico = NonNullable<Awaited<ReturnType<typeof leerDocumentoPublico>>>;

/** El cliente acepta o rechaza la cotización. */
export async function responderCotizacion(token: string, acepta: boolean, comentario: string): Promise<boolean> {
  const ref = await buscar(token);
  if (!ref) return false;
  const r = await comoEmpresa(ref.empresaId, async (tx) => {
    const d = await tx.documentoCobro.findUnique({ where: { id: ref.id } });
    if (!d || !sePuedeResponder(d.tipo, d.estado, d.venceEn, new Date())) return null;
    const hecho = await tx.documentoCobro.updateMany({ where: { id: d.id, estado: 'ENVIADA' }, data: { estado: acepta ? 'ACEPTADA' : 'RECHAZADA', respondidoEn: new Date() } });
    if (!hecho.count) return null;
    await registrarEvento({ empresaId: d.empresaId, membresiaId: null }, tx, {
      contactoId: d.contactoId,
      oportunidadId: d.oportunidadId,
      titulo: `El cliente ${acepta ? 'aceptó' : 'rechazó'} la cotización ${numeroVisible('COTIZACION', d.numero)}`,
      detalle: comentario.trim().slice(0, 1000) || null,
    });
    return d;
  });
  if (!r) return false;
  if (acepta) {
    try {
      await emitir(r.empresaId, [{ tipo: 'COTIZACION_ACEPTADA', contactoId: r.contactoId, documentoId: r.id, ...(r.oportunidadId ? { oportunidadId: r.oportunidadId } : {}) }]);
    } catch (e) {
      console.error('[cobros] automatizaciones', e);
    }
  }
  return true;
}

// --- Pagar en línea ------------------------------------------------------------------

type Inicio = { url: string } | { error: string };

async function paraPagar(token: string) {
  const ref = await buscar(token);
  if (!ref) return null;
  return comoEmpresa(ref.empresaId, async (tx) => {
    const d = await tx.documentoCobro.findUnique({
      where: { id: ref.id },
      include: {
        contacto: { select: { email: true } },
        empresa: { select: { nombre: true } },
        recurrente: { select: { cobroAutomatico: true, stripeMetodo: true, stripeCliente: true, estado: true, frecuencia: true, total: true, moneda: true } },
      },
    });
    if (!d || !sePuedePagar(d.tipo, d.estado)) return null;
    const falta = saldo(centavos(aNumero(d.total)), centavos(aNumero(d.pagado)));
    return falta > 0 ? { ...d, falta } : null;
  });
}

export async function pagarConStripe(token: string): Promise<Inicio> {
  const d = await paraPagar(token);
  if (!d) return { error: 'Este cobro ya no se puede pagar.' };
  const { stripe } = await proveedoresActivos(d.empresaId);
  if (!stripe) return { error: 'El pago con tarjeta no está disponible.' };
  const base = urlPublica();
  const r = d.recurrente;
  const guardar = r && r.cobroAutomatico && !r.stripeMetodo && r.estado === 'ACTIVO' && esFrecuencia(r.frecuencia);
  try {
    const s = await crearSesionStripe(stripe.claveSecreta, {
      ...(guardar
        ? {
            guardarTarjeta: {
              clienteStripe: r.stripeCliente,
              autorizacion: `Autorizo a ${d.empresa.nombre} a cobrar ${dineroExacto(aNumero(r.total), r.moneda)} a esta tarjeta ${FRECUENCIAS[r.frecuencia as keyof typeof FRECUENCIAS].toLowerCase()} hasta que lo cancele (puedo quitar la tarjeta desde el enlace del cobro).`,
            },
          }
        : {}),
      monto: d.falta,
      moneda: d.moneda,
      concepto: `${d.empresa.nombre} · ${numeroVisible('COBRO', d.numero)}${d.titulo ? ` · ${d.titulo}` : ''}`,
      correo: d.contacto.email,
      urlExito: `${base}/pago/stripe?d=${token}&s={CHECKOUT_SESSION_ID}`,
      urlCancelar: `${base}/d/${token}`,
      referencia: d.id,
    });
    await comoEmpresa(d.empresaId, (tx) =>
      tx.intentoPago.create({ data: { empresaId: d.empresaId, documentoId: d.id, proveedor: 'STRIPE', idExterno: s.id, monto: d.falta / 100 } }),
    );
    return { url: s.url };
  } catch (e) {
    console.error('[cobros] stripe', e);
    return { error: 'No se pudo abrir el pago con tarjeta. Intenta de nuevo en un momento.' };
  }
}

export async function pagarConPayphone(token: string): Promise<Inicio> {
  const d = await paraPagar(token);
  if (!d) return { error: 'Este cobro ya no se puede pagar.' };
  if (d.moneda !== 'USD') return { error: 'PayPhone solo cobra en dólares.' };
  const { payphone } = await proveedoresActivos(d.empresaId);
  if (!payphone) return { error: 'PayPhone no está disponible.' };
  const t = totales(leerLineas(d.lineas));
  // Corto y único: PayPhone lo devuelve al volver y con él se confirma.
  const clientTransactionId = randomBytes(9).toString('base64url').slice(0, 12);
  const base = urlPublica();
  try {
    const r = await prepararPayphone(payphone, {
      montos: montosPayphone(t, d.falta),
      clientTransactionId,
      referencia: `${d.empresa.nombre} ${numeroVisible('COBRO', d.numero)}`,
      urlRespuesta: `${base}/pago/payphone`,
      urlCancelar: `${base}/d/${token}`,
      correo: d.contacto.email,
    });
    await comoEmpresa(d.empresaId, (tx) =>
      tx.intentoPago.create({ data: { empresaId: d.empresaId, documentoId: d.id, proveedor: 'PAYPHONE', idExterno: clientTransactionId, monto: d.falta / 100 } }),
    );
    return { url: r.urlTarjeta };
  } catch (e) {
    console.error('[cobros] payphone', e);
    return { error: 'No se pudo abrir PayPhone. Intenta de nuevo en un momento.' };
  }
}

async function intento(proveedor: 'STRIPE' | 'PAYPHONE', idExterno: string) {
  return comoSistema((tx) =>
    tx.intentoPago.findUnique({
      where: { proveedor_idExterno: { proveedor, idExterno } },
      select: { id: true, empresaId: true, documentoId: true, estado: true, monto: true, documento: { select: { token: true, moneda: true, recurrenteId: true } } },
    }),
  );
}

async function marcarIntento(empresaId: string, id: string, estado: string, detalle: string | null) {
  await comoEmpresa(empresaId, (tx) => tx.intentoPago.update({ where: { id }, data: { estado, detalle: detalle?.slice(0, 300) ?? null } }));
}

/**
 * Revisa una sesión de Stripe y, si está pagada, registra el pago. Sirve para la
 * vuelta del cliente, el webhook y la revisión periódica: registrarPago no
 * cuenta dos veces el mismo pago.
 */
export async function revisarSesionStripe(sesionId: string): Promise<{ token: string; pagado: boolean } | null> {
  if (!/^cs_(test|live)_[A-Za-z0-9]{10,}$/.test(sesionId)) return null;
  const i = await intento('STRIPE', sesionId);
  if (!i) return null;
  if (i.estado === 'PAGADO') return { token: i.documento.token, pagado: true };
  const { stripe } = await proveedoresActivos(i.empresaId);
  if (!stripe) return { token: i.documento.token, pagado: false };
  const s = await leerSesionStripe(stripe.claveSecreta, sesionId);
  if (s.referencia !== i.documentoId) return null;
  if (s.pagada) {
    if (s.guardada && i.documento.recurrenteId) await guardarTarjeta(i.empresaId, i.documento.recurrenteId, s.guardada);
    const r = await registrarPago(i.empresaId, i.documentoId, { monto: s.monto, metodo: 'STRIPE', idExterno: s.pagoId ?? sesionId, referencia: s.pagoId });
    await marcarIntento(i.empresaId, i.id, r.ok ? 'PAGADO' : 'FALLIDO', r.ok ? null : r.error);
    return { token: i.documento.token, pagado: r.ok };
  }
  if (s.vencida) await marcarIntento(i.empresaId, i.id, 'VENCIDO', null);
  return { token: i.documento.token, pagado: false };
}

/** Vuelta de PayPhone: hay que confirmar en menos de 5 minutos o PayPhone reversa el pago. */
export async function volverDePayphone(id: number, clientTransactionId: string): Promise<{ token: string; pagado: boolean; mensaje?: string } | null> {
  if (!Number.isSafeInteger(id) || id <= 0 || !/^[A-Za-z0-9_-]{4,40}$/.test(clientTransactionId)) return null;
  const i = await intento('PAYPHONE', clientTransactionId);
  if (!i) return null;
  if (i.estado === 'PAGADO') return { token: i.documento.token, pagado: true };
  const { payphone } = await proveedoresActivos(i.empresaId);
  if (!payphone) return { token: i.documento.token, pagado: false, mensaje: 'PayPhone ya no está conectado en esta empresa.' };
  try {
    const c = await confirmarPayphone(payphone, id, clientTransactionId);
    if (!c.aprobado) {
      await marcarIntento(i.empresaId, i.id, 'FALLIDO', c.estado);
      return { token: i.documento.token, pagado: false, mensaje: 'El pago no se completó.' };
    }
    const r = await registrarPago(i.empresaId, i.documentoId, {
      monto: c.monto,
      metodo: 'PAYPHONE',
      idExterno: c.transaccion,
      referencia: [c.tarjeta, c.autorizacion && `autorización ${c.autorizacion}`].filter(Boolean).join(' · ') || null,
    });
    await marcarIntento(i.empresaId, i.id, r.ok ? 'PAGADO' : 'FALLIDO', r.ok ? null : r.error);
    return { token: i.documento.token, pagado: r.ok };
  } catch (e) {
    console.error('[cobros] payphone confirmar', e);
    return { token: i.documento.token, pagado: false, mensaje: 'No pudimos confirmar el pago con PayPhone. Si te cobraron, PayPhone lo devuelve solo.' };
  }
}

/** Aviso de Stripe a la cuenta de una empresa: se lee el evento desde Stripe con la clave de la empresa (no se confía en el cuerpo). */
export async function avisoStripe(empresaId: string, eventoId: string): Promise<boolean> {
  if (!/^[a-z0-9]{20,40}$/.test(empresaId) || !/^evt_[A-Za-z0-9]{10,}$/.test(eventoId)) return false;
  const { stripe } = await proveedoresActivos(empresaId).catch(() => ({ stripe: null }));
  if (!stripe) return false;
  const { default: Stripe } = await import('stripe');
  const e = await new Stripe(stripe.claveSecreta).events.retrieve(eventoId);
  if (e.type === 'payment_intent.succeeded') {
    // Cobro a una tarjeta guardada que quedó «procesando» al emitirse.
    const pi = e.data.object as { id: string; metadata?: Record<string, string> };
    if (pi.metadata?.origen !== 'olu' || !pi.metadata.referencia) return true;
    const p = await leerPagoStripe(stripe.claveSecreta, pi.id);
    const doc = await comoEmpresa(empresaId, (tx) => tx.documentoCobro.findUnique({ where: { id: p.referencia ?? '' }, select: { id: true, recurrenteId: true } }));
    if (p.pagado && doc?.recurrenteId) await registrarPago(empresaId, doc.id, { monto: p.monto / 100, metodo: 'STRIPE', idExterno: pi.id, referencia: 'Tarjeta guardada · cobro automático' });
    return true;
  }
  if (e.type !== 'checkout.session.completed' && e.type !== 'checkout.session.async_payment_succeeded') return true;
  const sesion = e.data.object as { id: string };
  const i = await intento('STRIPE', sesion.id);
  if (!i || i.empresaId !== empresaId) return true;
  await revisarSesionStripe(sesion.id);
  return true;
}

let ultimaRevision = 0;

/**
 * Cada pocos minutos: los pagos de Stripe que quedaron abiertos (el cliente
 * pagó y cerró la pestaña) y los de PayPhone que nadie confirmó (PayPhone ya
 * los reversó a los 5 minutos).
 */
export async function revisarIntentosPago(ahora = Date.now()): Promise<number> {
  if (ahora - ultimaRevision < 120_000) return 0;
  ultimaRevision = ahora;
  const pendientes = await comoSistema((tx) =>
    tx.intentoPago.findMany({
      where: { estado: 'PENDIENTE', creadoEn: { gte: new Date(ahora - 2 * 86_400_000) } },
      select: { id: true, empresaId: true, proveedor: true, idExterno: true, creadoEn: true },
      orderBy: { creadoEn: 'asc' },
      take: 100,
    }),
  );
  let pagados = 0;
  for (const p of pendientes) {
    try {
      if (p.proveedor === 'STRIPE') {
        const r = await revisarSesionStripe(p.idExterno);
        if (r?.pagado) pagados++;
      } else if (ahora - p.creadoEn.getTime() > 15 * 60_000) {
        await marcarIntento(p.empresaId, p.id, 'VENCIDO', 'No volvió de PayPhone a tiempo');
      }
    } catch (e) {
      console.error('[cobros] revisar intento', p.id, e);
    }
  }
  // Los muy viejos se dan por vencidos.
  await comoSistema((tx) => tx.intentoPago.updateMany({ where: { estado: 'PENDIENTE', creadoEn: { lt: new Date(ahora - 2 * 86_400_000) } }, data: { estado: 'VENCIDO' } }));
  return pagados;
}

/** La tarjeta que el cliente aceptó guardar al pagar un cobro recurrente. */
async function guardarTarjeta(empresaId: string, recurrenteId: string, g: { cliente: string; metodo: string; tarjeta: string }) {
  await comoEmpresa(empresaId, async (tx) => {
    const r = await tx.cobroRecurrente.findUnique({ where: { id: recurrenteId }, select: { cobroAutomatico: true, stripeMetodo: true, contactoId: true, titulo: true } });
    if (!r?.cobroAutomatico || r.stripeMetodo === g.metodo) return;
    await tx.cobroRecurrente.update({ where: { id: recurrenteId }, data: { stripeCliente: g.cliente, stripeMetodo: g.metodo, tarjeta: g.tarjeta, ultimoError: null } });
    await registrarEvento({ empresaId, membresiaId: null }, tx, {
      contactoId: r.contactoId,
      titulo: `Guardó su tarjeta ${g.tarjeta} para el cobro recurrente «${r.titulo}»`,
      detalle: 'Los próximos cobros se cargan solos a esta tarjeta.',
    });
  });
}

/** El cliente quita su tarjeta desde el enlace: los próximos cobros le llegan con enlace. */
export async function quitarTarjetaPublica(token: string): Promise<boolean> {
  const ref = await buscar(token);
  if (!ref) return false;
  const d = await comoEmpresa(ref.empresaId, (tx) => tx.documentoCobro.findUnique({ where: { id: ref.id }, select: { recurrenteId: true } }));
  if (!d?.recurrenteId) return false;
  return quitarTarjeta(ref.empresaId, d.recurrenteId, { membresiaId: null, nombre: 'el cliente, desde su enlace' });
}
