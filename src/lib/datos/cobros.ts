import 'server-only';
import { randomBytes } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { comoEmpresa, type Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, numero as aNumero, texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { iniciarConversacion } from './conversaciones.ts';
import { localAUtc } from '@/nucleo/fechas.ts';
import { dineroExacto } from '../formato.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import {
  aMonto,
  centavos,
  esTipo,
  estadoPorPagos,
  leerLineas,
  LINEAS,
  METODOS,
  METODOS_MANUALES,
  numeroVisible,
  revisarLineas,
  saldo,
  totales,
  type Linea,
  type Metodo,
  type TipoDocumento,
} from '@/cobros/reglas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Cotizaciones y cobros: los arma el equipo, el cliente los ve y los paga en
// un enlace público (src/lib/datos/cobros-publico.ts). Cada quien ve los de
// los contactos a su alcance.

export function urlPublica(): string {
  return (process.env.URL_PUBLICA ?? `http://localhost:${process.env.PORT ?? 3000}`).replace(/\/$/, '');
}

export function enlaceDocumento(token: string): string {
  return `${urlPublica()}/d/${token}`;
}

function sinPermiso(ctx: Contexto): string | null {
  return puede(ctx, 'COBROS') ? null : 'No tienes permiso para hacer cotizaciones ni cobros.';
}

async function alcance(ctx: Contexto, tx: Tx) {
  return { contacto: await filtroResponsable(ctx, tx) };
}

const dinero = (v: Prisma.Decimal | number | null | undefined) => aNumero(v);

// --- Lectura ------------------------------------------------------------------------

export interface FiltroDocumentos {
  tipo: TipoDocumento;
  estado?: string;
  contactoId?: string;
}

export async function listarDocumentos(ctx: Contexto, f: FiltroDocumentos) {
  return enEmpresa(ctx, async (tx) => {
    const where: Prisma.DocumentoCobroWhereInput = {
      tipo: f.tipo,
      ...(await alcance(ctx, tx)),
      ...(f.estado ? { estado: f.estado } : {}),
      ...(f.contactoId ? { contactoId: f.contactoId } : {}),
    };
    const [filas, resumen] = await Promise.all([
      tx.documentoCobro.findMany({
        where,
        select: {
          id: true,
          numero: true,
          titulo: true,
          estado: true,
          total: true,
          pagado: true,
          moneda: true,
          venceEn: true,
          creadoEn: true,
          contacto: { select: { id: true, nombres: true, apellidos: true } },
        },
        orderBy: { numero: 'desc' },
        take: 300,
      }),
      tx.documentoCobro.groupBy({ by: ['estado'], where: { tipo: f.tipo, ...(await alcance(ctx, tx)) }, _count: true, _sum: { total: true, pagado: true } }),
    ]);
    return {
      filas: filas.map((d) => ({ ...d, total: dinero(d.total), pagado: dinero(d.pagado), numeroVisible: numeroVisible(f.tipo, d.numero) })),
      resumen: resumen.map((r) => ({ estado: r.estado, cantidad: r._count, total: dinero(r._sum.total), pagado: dinero(r._sum.pagado) })),
    };
  });
}

/** Lo que necesita el editor: contactos a su alcance, productos y, si viene, lo que se precarga. */
export async function datosEditor(ctx: Contexto, previo: { contactoId?: string; oportunidadId?: string }) {
  return enEmpresa(ctx, async (tx) => {
    const filtro = await filtroResponsable(ctx, tx);
    const [contactos, productos] = await Promise.all([
      tx.contacto.findMany({
        where: filtro,
        select: { id: true, nombres: true, apellidos: true, email: true },
        orderBy: [{ nombres: 'asc' }, { apellidos: 'asc' }],
        take: 2000,
      }),
      tx.producto.findMany({ where: { activo: true }, select: { id: true, nombre: true, precio: true }, orderBy: { nombre: 'asc' }, take: 1000 }),
    ]);
    let lineas: Linea[] = [];
    let contactoId = previo.contactoId ?? '';
    let oportunidadId = '';
    let titulo = '';
    if (previo.oportunidadId) {
      const o = await tx.oportunidad.findFirst({
        where: { id: previo.oportunidadId, ...filtro },
        select: { id: true, titulo: true, contactoId: true, valor: true, lineas: { select: { cantidad: true, precioUnitario: true, producto: { select: { id: true, nombre: true } } } } },
      });
      if (o) {
        contactoId = o.contactoId;
        oportunidadId = o.id;
        titulo = o.titulo;
        lineas = o.lineas.length
          ? o.lineas.map((l) => ({ descripcion: l.producto.nombre, cantidad: l.cantidad, precio: dinero(l.precioUnitario), descuento: 0, impuesto: 0, productoId: l.producto.id }))
          : dinero(o.valor) > 0
            ? [{ descripcion: o.titulo, cantidad: 1, precio: dinero(o.valor), descuento: 0, impuesto: 0, productoId: null }]
            : [];
      }
    }
    const oportunidades = contactoId
      ? await tx.oportunidad.findMany({ where: { contactoId, ...filtro }, select: { id: true, titulo: true }, orderBy: { creadoEn: 'desc' }, take: 50 })
      : [];
    return {
      contactos: contactos.map((c) => ({ id: c.id, nombre: `${c.nombres} ${c.apellidos}`.trim(), email: c.email })),
      productos: productos.map((p) => ({ id: p.id, nombre: p.nombre, precio: dinero(p.precio) })),
      oportunidades,
      inicial: { contactoId, oportunidadId, titulo, lineas },
    };
  });
}

export async function cargarDocumento(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const d = await tx.documentoCobro.findFirst({
      where: { id, ...(await alcance(ctx, tx)) },
      include: {
        contacto: { select: { id: true, nombres: true, apellidos: true, email: true, telefono: true } },
        oportunidad: { select: { id: true, titulo: true } },
        origen: { select: { id: true, tipo: true, numero: true } },
        derivados: { select: { id: true, tipo: true, numero: true, estado: true } },
        autor: { select: { usuario: { select: { nombre: true } } } },
        pagos: {
          select: { id: true, monto: true, metodo: true, referencia: true, fecha: true, registradoPor: { select: { usuario: { select: { nombre: true } } } } },
          orderBy: { fecha: 'asc' },
        },
      },
    });
    if (!d || !esTipo(d.tipo)) return null;
    const [oportunidades, canales] = await Promise.all([
      tx.oportunidad.findMany({ where: { contactoId: d.contactoId, ...(await filtroResponsable(ctx, tx)) }, select: { id: true, titulo: true }, orderBy: { creadoEn: 'desc' }, take: 50 }),
      tx.canal.findMany({ where: { activo: true }, select: { id: true, nombre: true, tipo: true }, orderBy: { nombre: 'asc' } }),
    ]);
    const lineas = leerLineas(d.lineas);
    return {
      ...d,
      tipo: d.tipo as TipoDocumento,
      lineas,
      calculo: totales(lineas),
      total: dinero(d.total),
      pagado: dinero(d.pagado),
      saldo: aMonto(saldo(centavos(dinero(d.total)), centavos(dinero(d.pagado)))),
      numeroVisible: numeroVisible(d.tipo as TipoDocumento, d.numero),
      enlace: enlaceDocumento(d.token),
      pagos: d.pagos.map((p) => ({ ...p, monto: dinero(p.monto), metodoNombre: METODOS[p.metodo as Metodo] ?? p.metodo })),
      autor: d.autor?.usuario.nombre ?? null,
      oportunidades,
      canales,
    };
  });
}

export type VistaDocumento = NonNullable<Awaited<ReturnType<typeof cargarDocumento>>>;

/** Para la ficha del contacto. */
export async function documentosDeContacto(ctx: Contexto, contactoId: string) {
  if (!puede(ctx, 'COBROS')) return null;
  return enEmpresa(ctx, async (tx) => {
    const ds = await tx.documentoCobro.findMany({
      where: { contactoId, ...(await alcance(ctx, tx)) },
      select: { id: true, tipo: true, numero: true, estado: true, total: true, pagado: true, moneda: true, titulo: true },
      orderBy: { creadoEn: 'desc' },
      take: 20,
    });
    return ds.map((d) => ({ ...d, total: dinero(d.total), pagado: dinero(d.pagado), numeroVisible: numeroVisible(d.tipo as TipoDocumento, d.numero) }));
  });
}

// --- Crear y editar -------------------------------------------------------------------

function leerFormulario(datos: FormData) {
  let lineasCrudas: unknown = null;
  try {
    lineasCrudas = JSON.parse(String(datos.get('lineas') ?? '[]'));
  } catch {
    lineasCrudas = null;
  }
  return {
    contactoId: texto(datos, 'contactoId'),
    oportunidadId: texto(datos, 'oportunidadId'),
    titulo: texto(datos, 'titulo').slice(0, 200),
    notas: String(datos.get('notas') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000),
    venceEn: texto(datos, 'venceEn'),
    lineasCrudas,
  };
}

function nuevoToken(): string {
  return randomBytes(24).toString('base64url');
}

/** Crea con el siguiente número; si otro lo tomó al mismo tiempo, reintenta. */
export async function crearConNumero(tx: Tx, empresaId: string, tipo: TipoDocumento, data: Omit<Prisma.DocumentoCobroUncheckedCreateInput, 'numero' | 'empresaId' | 'tipo' | 'token'>) {
  // Bloqueo por empresa y tipo durante la transacción: dos altas a la vez no chocan.
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`cobros:${empresaId}:${tipo}`}))`;
  const ultimo = await tx.documentoCobro.aggregate({ where: { tipo }, _max: { numero: true } });
  return tx.documentoCobro.create({
    data: { ...data, empresaId, tipo, numero: (ultimo._max.numero ?? 0) + 1, token: nuevoToken() },
    select: { id: true, numero: true },
  });
}

export async function guardarDocumento(
  ctx: Contexto,
  id: string | null,
  tipoCrudo: string,
  datos: FormData,
): Promise<Estado & { id?: string }> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  if (!esTipo(tipoCrudo)) return { error: 'Tipo de documento inválido.' };
  const tipo = tipoCrudo;
  const f = leerFormulario(datos);
  const errores = revisarLineas(f.lineasCrudas);
  if (errores.length) return { error: errores.join(' ') };
  const lineas = LINEAS.parse(f.lineasCrudas);
  const t = totales(lineas);
  const venceEn = f.venceEn ? localAUtc(f.venceEn, ctx.empresa.zonaHoraria) : null;
  if (f.venceEn && !venceEn) return { error: 'Revisa la fecha de vencimiento.' };

  return enEmpresa(ctx, async (tx) => {
    const contacto = await tx.contacto.findUnique({ where: { id: f.contactoId }, select: { id: true, propietarioId: true } });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'Elige un contacto.' };
    let oportunidadId: string | null = null;
    if (f.oportunidadId) {
      const o = await tx.oportunidad.findFirst({ where: { id: f.oportunidadId, contactoId: contacto.id }, select: { id: true } });
      if (!o) return { error: 'Esa oportunidad no es de este contacto.' };
      oportunidadId = o.id;
    }
    const data = {
      contactoId: contacto.id,
      oportunidadId,
      titulo: f.titulo,
      notas: f.notas,
      venceEn,
      lineas: lineas as unknown as Prisma.InputJsonValue,
      subtotal: aMonto(t.subtotal),
      impuestos: aMonto(t.impuestos),
      total: aMonto(t.total),
    };
    if (id) {
      const r = await tx.documentoCobro.updateMany({ where: { id, tipo, estado: 'BORRADOR', ...(await alcance(ctx, tx)) }, data });
      if (!r.count) return { error: 'Solo se puede editar un borrador.' };
      return { ok: 'Guardado.', id };
    }
    const nuevo = await crearConNumero(tx, ctx.empresaId, tipo, { ...data, moneda: ctx.empresa.moneda, autorId: ctx.membresiaId });
    await auditar(ctx, tx, 'CREAR', 'DocumentoCobro', nuevo.id, numeroVisible(tipo, nuevo.numero));
    return { ok: 'Guardado.', id: nuevo.id };
  });
}

async function documentoEditable(ctx: Contexto, tx: Tx, id: string) {
  return tx.documentoCobro.findFirst({ where: { id, ...(await alcance(ctx, tx)) } });
}

/** Deja de ser borrador: la cotización queda «enviada» y el cobro «por cobrar». */
export async function emitirDocumento(ctx: Contexto, id: string): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  return enEmpresa(ctx, async (tx) => {
    const d = await documentoEditable(ctx, tx, id);
    if (!d) return { error: 'No existe.' };
    if (d.estado !== 'BORRADOR') return { ok: 'Ya estaba lista.' };
    const errores = revisarLineas(d.lineas);
    if (errores.length) return { error: errores.join(' ') };
    const estado = d.tipo === 'COTIZACION' ? 'ENVIADA' : 'PENDIENTE';
    await tx.documentoCobro.update({ where: { id }, data: { estado, enviadoEn: new Date() } });
    await registrarEvento(ctx, tx, {
      contactoId: d.contactoId,
      oportunidadId: d.oportunidadId,
      titulo: `${d.tipo === 'COTIZACION' ? 'Cotización' : 'Cobro'} ${numeroVisible(d.tipo as TipoDocumento, d.numero)} por ${dineroExacto(aNumero(d.total), d.moneda)}`,
    });
    return { ok: d.tipo === 'COTIZACION' ? 'Lista para enviar.' : 'Lista para cobrar.' };
  });
}

/** Manda el enlace por un canal (abre o sigue la conversación con el contacto). */
export async function enviarDocumento(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const d = await enEmpresa(ctx, async (tx) => documentoEditable(ctx, tx, id));
  if (!d) return { error: 'No existe.' };
  if (d.estado === 'BORRADOR') {
    const r = await emitirDocumento(ctx, id);
    if (r.error) return r;
  }
  if (d.estado === 'ANULADO') return { error: 'Está anulado.' };
  const mensaje = String(datos.get('texto') ?? '').trim();
  if (!mensaje.includes('/d/')) return { error: 'Deja el enlace en el mensaje: es lo que el cliente abre.' };
  const envio = new FormData();
  envio.set('canalId', texto(datos, 'canalId'));
  envio.set('texto', mensaje);
  envio.set('asunto', `${d.tipo === 'COTIZACION' ? 'Cotización' : 'Cobro'} ${numeroVisible(d.tipo as TipoDocumento, d.numero)} de ${ctx.empresa.nombre}`);
  const r = await iniciarConversacion(ctx, d.contactoId, envio);
  if (r.error) return { error: r.error };
  await enEmpresa(ctx, (tx) => tx.documentoCobro.update({ where: { id }, data: { enviadoEn: new Date() } }));
  return { ok: 'Enviado. La respuesta del cliente llega a Conversaciones.' };
}

export async function cambiarOportunidad(ctx: Contexto, id: string, oportunidadId: string): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  return enEmpresa(ctx, async (tx) => {
    const d = await documentoEditable(ctx, tx, id);
    if (!d) return { error: 'No existe.' };
    if (oportunidadId && !(await tx.oportunidad.count({ where: { id: oportunidadId, contactoId: d.contactoId } }))) return { error: 'Esa oportunidad no es de este contacto.' };
    await tx.documentoCobro.update({ where: { id }, data: { oportunidadId: oportunidadId || null } });
    return { ok: 'Listo.' };
  });
}

/** La cotización la acepta o la rechaza alguien del equipo (p. ej. el cliente lo dijo por teléfono). */
export async function responderCotizacionInterna(ctx: Contexto, id: string, acepta: boolean): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  const r = await enEmpresa(ctx, async (tx) => {
    const d = await documentoEditable(ctx, tx, id);
    if (!d || d.tipo !== 'COTIZACION' || !['ENVIADA', 'BORRADOR'].includes(d.estado)) return null;
    await tx.documentoCobro.update({ where: { id }, data: { estado: acepta ? 'ACEPTADA' : 'RECHAZADA', respondidoEn: new Date() } });
    await registrarEvento(ctx, tx, {
      contactoId: d.contactoId,
      oportunidadId: d.oportunidadId,
      titulo: `Cotización ${numeroVisible('COTIZACION', d.numero)} ${acepta ? 'aceptada' : 'rechazada'} (lo marcó el equipo)`,
    });
    return d;
  });
  if (!r) return { error: 'Solo una cotización enviada se puede aceptar o rechazar.' };
  if (acepta) await emitirSeguro(ctx.empresaId, [{ tipo: 'COTIZACION_ACEPTADA', contactoId: r.contactoId, documentoId: r.id, ...(r.oportunidadId ? { oportunidadId: r.oportunidadId } : {}) }]);
  return { ok: acepta ? 'Marcada como aceptada.' : 'Marcada como rechazada.' };
}

/** Crea un cobro (borrador) con las mismas líneas de la cotización. */
export async function cobrarCotizacion(ctx: Contexto, id: string): Promise<string | null> {
  if (sinPermiso(ctx)) return null;
  return enEmpresa(ctx, async (tx) => {
    const c = await documentoEditable(ctx, tx, id);
    if (!c || c.tipo !== 'COTIZACION') return null;
    const nuevo = await crearConNumero(tx, ctx.empresaId, 'COBRO', {
      contactoId: c.contactoId,
      oportunidadId: c.oportunidadId,
      origenId: c.id,
      titulo: c.titulo,
      notas: c.notas,
      lineas: c.lineas as Prisma.InputJsonValue,
      subtotal: c.subtotal,
      impuestos: c.impuestos,
      total: c.total,
      moneda: c.moneda,
      autorId: ctx.membresiaId,
    });
    await auditar(ctx, tx, 'CREAR', 'DocumentoCobro', nuevo.id, `${numeroVisible('COBRO', nuevo.numero)} desde ${numeroVisible('COTIZACION', c.numero)}`);
    return nuevo.id;
  });
}

export async function duplicarDocumento(ctx: Contexto, id: string): Promise<string | null> {
  if (sinPermiso(ctx)) return null;
  return enEmpresa(ctx, async (tx) => {
    const c = await documentoEditable(ctx, tx, id);
    if (!c || !esTipo(c.tipo)) return null;
    const nuevo = await crearConNumero(tx, ctx.empresaId, c.tipo, {
      contactoId: c.contactoId,
      oportunidadId: c.oportunidadId,
      titulo: c.titulo,
      notas: c.notas,
      lineas: c.lineas as Prisma.InputJsonValue,
      subtotal: c.subtotal,
      impuestos: c.impuestos,
      total: c.total,
      moneda: c.moneda,
      autorId: ctx.membresiaId,
    });
    return nuevo.id;
  });
}

export async function eliminarBorrador(ctx: Contexto, id: string): Promise<boolean> {
  if (sinPermiso(ctx)) return false;
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.documentoCobro.deleteMany({ where: { id, estado: 'BORRADOR', ...(await alcance(ctx, tx)) } });
    if (r.count) await auditar(ctx, tx, 'ELIMINAR', 'DocumentoCobro', id);
    return r.count > 0;
  });
}

/** Un cobro sin pagos se anula; con pagos, no (hay que devolver el dinero por fuera primero). */
export async function anularCobro(ctx: Contexto, id: string): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  return enEmpresa(ctx, async (tx) => {
    const d = await documentoEditable(ctx, tx, id);
    if (!d || d.tipo !== 'COBRO') return { error: 'No existe.' };
    if (aNumero(d.pagado) > 0) return { error: 'Tiene pagos registrados: no se puede anular.' };
    if (!['PENDIENTE', 'BORRADOR'].includes(d.estado)) return { error: 'Ya no se puede anular.' };
    await tx.documentoCobro.update({ where: { id }, data: { estado: 'ANULADO' } });
    await auditar(ctx, tx, 'ANULAR', 'DocumentoCobro', id, numeroVisible('COBRO', d.numero));
    await registrarEvento(ctx, tx, { contactoId: d.contactoId, oportunidadId: d.oportunidadId, titulo: `Cobro ${numeroVisible('COBRO', d.numero)} anulado` });
    return { ok: 'Anulado.' };
  });
}

// --- Pagos ---------------------------------------------------------------------------

/** Las automatizaciones no deben tumbar un pago ya guardado. */
async function emitirSeguro(empresaId: string, eventos: Evento[]) {
  try {
    await emitir(empresaId, eventos);
  } catch (e) {
    console.error('[cobros] no se pudieron disparar las automatizaciones', e);
  }
}

/**
 * Guarda un pago y recalcula el cobro. Lo usan el registro a mano y las
 * pasarelas. Un mismo pago del proveedor (idExterno) nunca se cuenta dos veces.
 */
export async function registrarPago(
  empresaId: string,
  documentoId: string,
  p: { monto: number; metodo: Metodo; referencia?: string | null; idExterno?: string | null; fecha?: Date; registradoPorId?: string | null },
): Promise<{ ok: true; duplicado?: boolean } | { ok: false; error: string }> {
  const r = await comoEmpresa(empresaId, async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "DocumentoCobro" WHERE "id" = ${documentoId} FOR UPDATE`;
    const d = await tx.documentoCobro.findUnique({ where: { id: documentoId } });
    if (!d || d.tipo !== 'COBRO') return { ok: false as const, error: 'El cobro no existe.' };
    if (d.estado === 'BORRADOR' || d.estado === 'ANULADO') return { ok: false as const, error: 'Ese cobro no está para pagarse.' };
    if (p.idExterno && (await tx.pago.count({ where: { metodo: p.metodo, idExterno: p.idExterno } }))) return { ok: true as const, duplicado: true };
    await tx.pago.create({
      data: {
        empresaId,
        documentoId,
        monto: aMonto(p.monto),
        metodo: p.metodo,
        referencia: p.referencia?.slice(0, 200) || null,
        idExterno: p.idExterno ?? null,
        fecha: p.fecha ?? new Date(),
        registradoPorId: p.registradoPorId ?? null,
      },
    });
    const suma = await tx.pago.aggregate({ where: { documentoId }, _sum: { monto: true } });
    const pagado = centavos(aNumero(suma._sum.monto));
    const estado = estadoPorPagos(centavos(aNumero(d.total)), pagado, d.estado);
    await tx.documentoCobro.update({
      where: { id: documentoId },
      data: { pagado: aMonto(pagado), estado, ...(estado === 'PAGADO' && !d.pagadoEn ? { pagadoEn: new Date() } : {}) },
    });
    await registrarEvento({ empresaId, membresiaId: p.registradoPorId ?? null }, tx, {
      contactoId: d.contactoId,
      oportunidadId: d.oportunidadId,
      titulo: `Pagó ${dineroExacto(aMonto(p.monto), d.moneda)} del cobro ${numeroVisible('COBRO', d.numero)} (${METODOS[p.metodo]})`,
      detalle: estado === 'PAGADO' ? 'Cobro pagado del todo.' : `Falta ${dineroExacto(aMonto(saldo(centavos(aNumero(d.total)), pagado)), d.moneda)}.`,
    });
    return { ok: true as const, evento: { contactoId: d.contactoId, oportunidadId: d.oportunidadId, completo: estado === 'PAGADO' } };
  });
  if (!r.ok || !('evento' in r) || !r.evento) return r.ok ? { ok: true, duplicado: true } : r;
  const e = r.evento;
  await emitirSeguro(empresaId, [{ tipo: 'PAGO_RECIBIDO', contactoId: e.contactoId, documentoId, completo: e.completo, ...(e.oportunidadId ? { oportunidadId: e.oportunidadId } : {}) }]);
  return { ok: true };
}

export async function registrarPagoManual(ctx: Contexto, id: string, datos: FormData): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  const metodo = texto(datos, 'metodo') as Metodo;
  if (!METODOS_MANUALES.includes(metodo)) return { error: 'Elige cómo pagó.' };
  const monto = centavos(Number(texto(datos, 'monto').replace(',', '.')));
  if (!Number.isFinite(monto) || monto <= 0) return { error: 'Escribe cuánto pagó.' };
  const fechaTexto = texto(datos, 'fecha');
  const fecha = fechaTexto ? localAUtc(fechaTexto, ctx.empresa.zonaHoraria) : new Date();
  if (!fecha || fecha.getTime() > Date.now() + 86_400_000) return { error: 'Revisa la fecha del pago.' };
  const d = await enEmpresa(ctx, async (tx) => documentoEditable(ctx, tx, id));
  if (!d) return { error: 'No existe.' };
  const falta = saldo(centavos(aNumero(d.total)), centavos(aNumero(d.pagado)));
  if (monto > falta) return { error: `Es más de lo que falta (${dineroExacto(aMonto(falta), d.moneda)}).` };
  const r = await registrarPago(ctx.empresaId, id, { monto, metodo, referencia: texto(datos, 'referencia'), fecha, registradoPorId: ctx.membresiaId });
  if (!r.ok) return { error: r.error };
  await enEmpresa(ctx, (tx) => auditar(ctx, tx, 'REGISTRAR_PAGO', 'DocumentoCobro', id, `${aMonto(monto).toFixed(2)} ${METODOS[metodo]}`));
  return { ok: 'Pago registrado.' };
}

/** Quita un pago registrado a mano (por error). Los de Stripe y PayPhone se devuelven en su panel. */
export async function quitarPago(ctx: Contexto, documentoId: string, pagoId: string): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  return enEmpresa(ctx, async (tx) => {
    const d = await documentoEditable(ctx, tx, documentoId);
    const p = d && (await tx.pago.findFirst({ where: { id: pagoId, documentoId } }));
    if (!d || !p) return { error: 'No existe.' };
    if (!METODOS_MANUALES.includes(p.metodo as Metodo)) return { error: 'Los pagos en línea se devuelven desde Stripe o PayPhone.' };
    await tx.pago.delete({ where: { id: p.id } });
    const suma = await tx.pago.aggregate({ where: { documentoId }, _sum: { monto: true } });
    const pagado = centavos(aNumero(suma._sum.monto));
    const estado = estadoPorPagos(centavos(aNumero(d.total)), pagado, d.estado === 'PAGADO' || d.estado === 'PARCIAL' ? 'PENDIENTE' : d.estado);
    await tx.documentoCobro.update({ where: { id: documentoId }, data: { pagado: aMonto(pagado), estado, ...(estado !== 'PAGADO' ? { pagadoEn: null } : {}) } });
    await auditar(ctx, tx, 'QUITAR_PAGO', 'DocumentoCobro', documentoId, `${aNumero(p.monto).toFixed(2)} ${p.metodo}`);
    return { ok: 'Pago quitado.' };
  });
}

/** Total cobrado en un periodo, para los reportes. */
export async function cobradoEnPeriodo(tx: Tx, desde: Date, hasta: Date, propietarios: string[] | null) {
  const r = await tx.pago.aggregate({
    where: { fecha: { gte: desde, lt: hasta }, ...(propietarios ? { documento: { contacto: { propietarioId: { in: propietarios } } } } : {}) },
    _sum: { monto: true },
    _count: true,
  });
  return { monto: aNumero(r._sum.monto), cantidad: r._count };
}
