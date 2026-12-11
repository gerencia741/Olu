import 'server-only';
import { Prisma } from '@prisma/client';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, numero as aNumero, texto } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { empresaAlDia } from './suscripcion.ts';
import { crearConNumero, datosEditor, enlaceDocumento, registrarPago } from './cobros.ts';
import { enviarAutomatico } from './conversaciones.ts';
import { proveedoresActivos } from './proveedores-pago.ts';
import { cobrarTarjetaGuardada, soltarTarjeta } from '../pasarelas.ts';
import { dineroExacto, fechaEn } from '../formato.ts';
import { diaLocal, localAUtc } from '@/nucleo/fechas.ts';
import { aMonto, centavos, LINEAS, numeroVisible, revisarLineas, totales, leerLineas } from '@/cobros/reglas.ts';
import {
  alMes,
  describir,
  diaDelPeriodo,
  esDia,
  esFrecuencia,
  llenarMensaje,
  MENSAJE_PREDETERMINADO,
  MENSAJE_RECORDATORIO,
  quedan,
  revisarMensaje,
  sumarDias,
  type Frecuencia,
} from '@/cobros/recurrentes.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Cobros recurrentes: el equipo arma el cobro una vez y olú emite uno nuevo
// cada periodo, manda el enlace por el canal elegido y, si el cliente guardó
// su tarjeta al pagar el primero, la cobra sola (Stripe de la empresa).

/** Hora local a la que salen los cobros del día. */
const HORA_DE_EMISION = '08:00';

function sinPermiso(ctx: Contexto): string | null {
  return puede(ctx, 'COBROS') ? null : 'No tienes permiso para hacer cobros.';
}

async function alcance(ctx: Contexto, tx: Tx) {
  return { contacto: await filtroResponsable(ctx, tx) };
}

function instanteDe(dia: string, zona: string): Date {
  return localAUtc(`${dia}T${HORA_DE_EMISION}`, zona)!;
}

function proximo(r: { diaInicio: string; frecuencia: string; cuotas: number | null }, emitidos: number, zona: string): Date | null {
  if (!esFrecuencia(r.frecuencia) || !quedan(r.cuotas, emitidos)) return null;
  return instanteDe(diaDelPeriodo(r.diaInicio, r.frecuencia, emitidos), zona);
}

// --- Lectura -------------------------------------------------------------------------

export async function listarRecurrentes(ctx: Contexto, estado?: string) {
  return enEmpresa(ctx, async (tx) => {
    const filtro = await alcance(ctx, tx);
    const filas = await tx.cobroRecurrente.findMany({
      where: { ...filtro, ...(estado ? { estado } : {}) },
      select: {
        id: true,
        titulo: true,
        total: true,
        moneda: true,
        frecuencia: true,
        diaInicio: true,
        proximoEn: true,
        cuotas: true,
        emitidos: true,
        estado: true,
        tarjeta: true,
        cobroAutomatico: true,
        ultimoError: true,
        contacto: { select: { id: true, nombres: true, apellidos: true } },
      },
      orderBy: [{ estado: 'asc' }, { proximoEn: { sort: 'asc', nulls: 'last' } }],
      take: 500,
    });
    const activos = await tx.cobroRecurrente.findMany({ where: { ...filtro, estado: 'ACTIVO' }, select: { total: true, frecuencia: true } });
    const mensual = activos.reduce((s, a) => s + (esFrecuencia(a.frecuencia) ? alMes(centavos(aNumero(a.total)), a.frecuencia) : 0), 0);
    return {
      filas: filas.map((f) => ({
        ...f,
        total: aNumero(f.total),
        contacto: { id: f.contacto.id, nombre: `${f.contacto.nombres} ${f.contacto.apellidos}`.trim() },
        cuando: esFrecuencia(f.frecuencia) ? describir(f.frecuencia, f.diaInicio) : f.frecuencia,
      })),
      resumen: { activos: activos.length, mensual: aMonto(mensual) },
    };
  });
}

export async function datosEditorRecurrente(ctx: Contexto, contactoId?: string) {
  const base = await datosEditor(ctx, { contactoId });
  const canales = await enEmpresa(ctx, (tx) =>
    tx.canal.findMany({ where: { activo: true, tipo: { in: ['WHATSAPP', 'CORREO', 'PRUEBA'] } }, select: { id: true, nombre: true, tipo: true }, orderBy: { creadoEn: 'asc' } }),
  );
  const { stripe } = await proveedoresActivos(ctx.empresaId);
  return { ...base, canales, conStripe: !!stripe };
}

export async function cargarRecurrente(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.cobroRecurrente.findFirst({
      where: { id, ...(await alcance(ctx, tx)) },
      include: {
        contacto: { select: { id: true, nombres: true, apellidos: true, email: true, telefono: true } },
        oportunidad: { select: { id: true, titulo: true } },
        canal: { select: { id: true, nombre: true, tipo: true } },
        documentos: {
          select: { id: true, numero: true, periodo: true, total: true, pagado: true, estado: true, venceEn: true, creadoEn: true },
          orderBy: { periodo: 'desc' },
          take: 60,
        },
      },
    });
    if (!r) return null;
    const frecuencia = r.frecuencia as Frecuencia;
    return {
      ...r,
      total: aNumero(r.total),
      lineas: leerLineas(r.lineas),
      frecuencia,
      cuando: describir(frecuencia, r.diaInicio),
      contactoNombre: `${r.contacto.nombres} ${r.contacto.apellidos}`.trim(),
      documentos: r.documentos.map((d) => ({ ...d, numero: numeroVisible('COBRO', d.numero), total: aNumero(d.total), pagado: aNumero(d.pagado) })),
    };
  });
}

export async function recurrentesDeContacto(ctx: Contexto, contactoId: string) {
  if (!puede(ctx, 'COBROS')) return [];
  return enEmpresa(ctx, async (tx) => {
    const filas = await tx.cobroRecurrente.findMany({
      where: { contactoId, estado: { in: ['ACTIVO', 'PAUSADO'] }, ...(await alcance(ctx, tx)) },
      select: { id: true, titulo: true, total: true, moneda: true, frecuencia: true, diaInicio: true, proximoEn: true, estado: true, tarjeta: true },
      orderBy: { creadoEn: 'desc' },
    });
    return filas.map((f) => ({ ...f, total: aNumero(f.total), cuando: esFrecuencia(f.frecuencia) ? describir(f.frecuencia, f.diaInicio) : f.frecuencia }));
  });
}

// --- Crear y editar ----------------------------------------------------------------------

export async function guardarRecurrente(ctx: Contexto, id: string | null, datos: FormData): Promise<Estado & { id?: string }> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  let crudas: unknown = null;
  try {
    crudas = JSON.parse(String(datos.get('lineas') ?? '[]'));
  } catch {
    crudas = null;
  }
  const errores = revisarLineas(crudas);
  if (errores.length) return { error: errores.join(' ') };
  const lineas = LINEAS.parse(crudas);
  const t = totales(lineas);
  if (t.total <= 0) return { error: 'El cobro tiene que ser mayor a cero.' };

  const titulo = texto(datos, 'titulo').slice(0, 200);
  if (!titulo) return { error: 'Ponle un título: es lo que el cliente ve en cada cobro (p. ej. «Mensualidad del gimnasio»).' };
  const frecuencia = texto(datos, 'frecuencia');
  if (!esFrecuencia(frecuencia)) return { error: 'Elige cada cuánto se cobra.' };
  const diaInicio = texto(datos, 'diaInicio');
  if (!esDia(diaInicio)) return { error: 'Elige el día del primer cobro.' };
  const hoy = diaLocal(new Date(), ctx.empresa.zonaHoraria);
  const cuotasTexto = texto(datos, 'cuotas');
  const cuotas = cuotasTexto ? Number.parseInt(cuotasTexto, 10) : null;
  if (cuotas !== null && (!Number.isInteger(cuotas) || cuotas < 1 || cuotas > 600)) return { error: 'Las cuotas van de 1 a 600 (o en blanco para que no termine).' };
  const diasParaPagar = Number.parseInt(texto(datos, 'diasParaPagar') || '5', 10);
  if (!Number.isInteger(diasParaPagar) || diasParaPagar < 0 || diasParaPagar > 90) return { error: 'Los días para pagar van de 0 a 90.' };
  const canalId = texto(datos, 'canalId') || null;
  const mensaje = String(datos.get('mensaje') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 1500) || MENSAJE_PREDETERMINADO;
  if (canalId) {
    const e = revisarMensaje(mensaje);
    if (e) return { error: e };
  }
  const plantilla = texto(datos, 'plantilla').slice(0, 100);
  if (plantilla && !/^[a-z0-9_]+$/.test(plantilla)) return { error: 'La plantilla de WhatsApp va en minúsculas, números y _.' };
  const cobroAutomatico = datos.get('cobroAutomatico') === 'on';
  const notas = String(datos.get('notas') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 4000);

  return enEmpresa(ctx, async (tx) => {
    const previo = id
      ? await tx.cobroRecurrente.findFirst({ where: { id, ...(await alcance(ctx, tx)) }, select: { id: true, emitidos: true, estado: true, diaInicio: true, contactoId: true } })
      : null;
    if (id && !previo) return { error: 'No existe.' };
    if (previo && (previo.estado === 'CANCELADO' || previo.estado === 'TERMINADO')) return { error: 'Ya terminó: crea uno nuevo.' };
    // El día de inicio solo se cambia mientras no haya salido ninguno.
    const inicio = previo && previo.emitidos > 0 ? previo.diaInicio : diaInicio;
    if (!previo?.emitidos && inicio < hoy) return { error: 'El primer cobro no puede ser en el pasado.' };
    if (previo && cuotas !== null && cuotas < previo.emitidos) return { error: `Ya salieron ${previo.emitidos} cobros: las cuotas no pueden ser menos.` };

    const contactoId = previo?.contactoId ?? texto(datos, 'contactoId');
    const contacto = await tx.contacto.findUnique({ where: { id: contactoId }, select: { id: true, propietarioId: true } });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'Elige un contacto.' };
    const oportunidadTexto = texto(datos, 'oportunidadId');
    const oportunidad = oportunidadTexto
      ? await tx.oportunidad.findFirst({ where: { id: oportunidadTexto, contactoId: contacto.id }, select: { id: true } })
      : null;
    if (oportunidadTexto && !oportunidad) return { error: 'Esa oportunidad no es de este contacto.' };
    if (canalId && !(await tx.canal.count({ where: { id: canalId, activo: true, tipo: { in: ['WHATSAPP', 'CORREO', 'PRUEBA'] } } }))) {
      return { error: 'Elige un canal de WhatsApp o correo activo.' };
    }

    const emitidos = previo?.emitidos ?? 0;
    const estado = previo?.estado ?? 'ACTIVO';
    const data = {
      oportunidadId: oportunidad?.id ?? null,
      titulo,
      notas,
      lineas: lineas as unknown as Prisma.InputJsonValue,
      total: aMonto(t.total),
      frecuencia,
      diaInicio: inicio,
      cuotas,
      diasParaPagar,
      canalId,
      mensaje,
      plantilla,
      cobroAutomatico,
      proximoEn: estado === 'ACTIVO' ? proximo({ diaInicio: inicio, frecuencia, cuotas }, emitidos, ctx.empresa.zonaHoraria) : null,
      ...(quedan(cuotas, emitidos) ? {} : { estado: 'TERMINADO' }),
    };
    if (previo) {
      await tx.cobroRecurrente.update({ where: { id: previo.id }, data });
      await auditar(ctx, tx, 'EDITAR', 'CobroRecurrente', previo.id, titulo);
      return { ok: 'Guardado.', id: previo.id };
    }
    const nuevo = await tx.cobroRecurrente.create({
      data: { ...data, empresaId: ctx.empresaId, contactoId: contacto.id, moneda: ctx.empresa.moneda, autorId: ctx.membresiaId },
      select: { id: true },
    });
    await registrarEvento(ctx, tx, {
      contactoId: contacto.id,
      oportunidadId: oportunidad?.id ?? null,
      titulo: `Cobro recurrente: ${titulo}`,
      detalle: `${dineroExacto(aMonto(t.total), ctx.empresa.moneda)} · ${describir(frecuencia, inicio).toLowerCase()}${cuotas ? ` · ${cuotas} cobros` : ''}`,
    });
    await auditar(ctx, tx, 'CREAR', 'CobroRecurrente', nuevo.id, titulo);
    return { ok: 'Guardado.', id: nuevo.id };
  });
}

export async function cambiarEstadoRecurrente(ctx: Contexto, id: string, accion: 'PAUSAR' | 'REANUDAR' | 'CANCELAR'): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  return enEmpresa(ctx, async (tx) => {
    const r = await tx.cobroRecurrente.findFirst({ where: { id, ...(await alcance(ctx, tx)) } });
    if (!r) return { error: 'No existe.' };
    if (r.estado === 'CANCELADO' || r.estado === 'TERMINADO') return { error: 'Ya terminó.' };
    let data: Prisma.CobroRecurrenteUpdateInput;
    if (accion === 'PAUSAR') data = { estado: 'PAUSADO', proximoEn: null };
    else if (accion === 'CANCELAR') data = { estado: 'CANCELADO', proximoEn: null };
    else {
      // Al reanudar no se cobran los periodos que pasaron en pausa: se salta al siguiente que no haya pasado.
      const zona = ctx.empresa.zonaHoraria;
      const hoy = diaLocal(new Date(), zona);
      let n = r.emitidos;
      let saltados = 0;
      while (esFrecuencia(r.frecuencia) && quedan(r.cuotas, n) && diaDelPeriodo(r.diaInicio, r.frecuencia, n) < hoy && saltados < 1000) {
        n++;
        saltados++;
      }
      const siguiente = proximo(r, n, zona);
      data = siguiente
        ? { estado: 'ACTIVO', proximoEn: siguiente, emitidos: n, ultimoError: null }
        : { estado: 'TERMINADO', proximoEn: null, emitidos: n };
    }
    await tx.cobroRecurrente.update({ where: { id }, data });
    const palabra = { PAUSAR: 'pausado', REANUDAR: 'reanudado', CANCELAR: 'cancelado' }[accion];
    await registrarEvento(ctx, tx, { contactoId: r.contactoId, oportunidadId: r.oportunidadId, titulo: `Cobro recurrente ${palabra}: ${r.titulo}` });
    await auditar(ctx, tx, accion, 'CobroRecurrente', id, r.titulo);
    return { ok: `Cobro recurrente ${palabra}.` };
  });
}

/** El equipo quita la tarjeta guardada (o la quita el cliente desde su enlace). */
export async function quitarTarjeta(empresaId: string, id: string, quien: { membresiaId: string | null; nombre: string }): Promise<boolean> {
  const r = await comoEmpresa(empresaId, (tx) => tx.cobroRecurrente.findUnique({ where: { id }, select: { stripeMetodo: true, contactoId: true, titulo: true, tarjeta: true } }));
  if (!r?.stripeMetodo) return false;
  const { stripe } = await proveedoresActivos(empresaId);
  if (stripe) await soltarTarjeta(stripe.claveSecreta, r.stripeMetodo).catch((e) => console.error('[recurrentes] soltar tarjeta', e));
  await comoEmpresa(empresaId, async (tx) => {
    await tx.cobroRecurrente.update({ where: { id }, data: { stripeMetodo: null, tarjeta: null } });
    await registrarEvento({ empresaId, membresiaId: quien.membresiaId }, tx, {
      contactoId: r.contactoId,
      titulo: `Se quitó la tarjeta ${r.tarjeta ?? ''} del cobro recurrente «${r.titulo}»`.replace('  ', ' '),
      detalle: `Lo hizo ${quien.nombre}. Los próximos cobros se mandan con enlace.`,
    });
  });
  return true;
}

export async function quitarTarjetaPorEquipo(ctx: Contexto, id: string): Promise<Estado> {
  if (sinPermiso(ctx)) return { error: 'Sin permiso.' };
  const visible = await enEmpresa(ctx, async (tx) => tx.cobroRecurrente.count({ where: { id, ...(await alcance(ctx, tx)) } }));
  if (!visible) return { error: 'No existe.' };
  return (await quitarTarjeta(ctx.empresaId, id, { membresiaId: ctx.membresiaId, nombre: ctx.nombre })) ? { ok: 'Tarjeta quitada.' } : { error: 'No había tarjeta guardada.' };
}

/** Emite ya el siguiente cobro (sin esperar su día). */
export async function emitirAhora(ctx: Contexto, id: string): Promise<Estado> {
  const no = sinPermiso(ctx);
  if (no) return { error: no };
  const r = await enEmpresa(ctx, async (tx) => tx.cobroRecurrente.findFirst({ where: { id, ...(await alcance(ctx, tx)) }, select: { estado: true } }));
  if (!r) return { error: 'No existe.' };
  if (r.estado !== 'ACTIVO') return { error: 'Solo se emite si está activo.' };
  const hecho = await emitirPeriodo(ctx.empresaId, id, true);
  return hecho.ok ? { ok: hecho.aviso ?? 'Cobro emitido.' } : { error: hecho.error };
}

// --- El motor ----------------------------------------------------------------------------

type Resultado = { ok: true; documentoId: string; aviso?: string } | { ok: false; error: string };

/**
 * Emite el cobro del siguiente periodo de un recurrente. "forzar": aunque no
 * haya llegado su día. Nunca emite dos veces el mismo periodo (único por
 * recurrente y periodo, más el bloqueo de la fila).
 */
export async function emitirPeriodo(empresaId: string, id: string, forzar = false): Promise<Resultado> {
  const creado = await comoEmpresa(empresaId, async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "CobroRecurrente" WHERE "id" = ${id} FOR UPDATE`;
    const r = await tx.cobroRecurrente.findUnique({
      where: { id },
      include: { empresa: { select: { nombre: true, zonaHoraria: true } }, contacto: { select: { nombres: true } } },
    });
    if (!r || r.estado !== 'ACTIVO' || !esFrecuencia(r.frecuencia)) return { error: 'No está activo.' };
    if (!quedan(r.cuotas, r.emitidos)) return { error: 'Ya salieron todos los cobros.' };
    if (!forzar && (!r.proximoEn || r.proximoEn > new Date())) return { error: 'Todavía no le toca.' };
    if (!(await empresaAlDia(tx)).alDia) return { error: 'La cuenta de la empresa tiene un pago pendiente.' };

    const periodo = r.emitidos + 1;
    const zona = r.empresa.zonaHoraria;
    const diaPeriodo = diaDelPeriodo(r.diaInicio, r.frecuencia, r.emitidos);
    const hoy = diaLocal(new Date(), zona);
    const venceDia = sumarDias(diaPeriodo > hoy ? diaPeriodo : hoy, r.diasParaPagar);
    const lineas = leerLineas(r.lineas);
    const t = totales(lineas);
    const doc = await crearConNumero(tx, empresaId, 'COBRO', {
      contactoId: r.contactoId,
      oportunidadId: r.oportunidadId,
      titulo: r.cuotas ? `${r.titulo} (${periodo} de ${r.cuotas})` : r.titulo,
      notas: r.notas,
      lineas: lineas as unknown as Prisma.InputJsonValue,
      moneda: r.moneda,
      subtotal: aMonto(t.subtotal),
      impuestos: aMonto(t.impuestos),
      total: aMonto(t.total),
      estado: 'PENDIENTE',
      venceEn: localAUtc(venceDia, zona),
      enviadoEn: new Date(),
      recurrenteId: r.id,
      periodo,
      autorId: r.autorId,
    });
    const siguiente = proximo(r, periodo, zona);
    await tx.cobroRecurrente.update({
      where: { id: r.id },
      data: { emitidos: periodo, proximoEn: siguiente, ultimoError: null, ...(siguiente ? {} : { estado: 'TERMINADO' }) },
    });
    const numero = numeroVisible('COBRO', doc.numero);
    await registrarEvento({ empresaId, membresiaId: null }, tx, {
      contactoId: r.contactoId,
      oportunidadId: r.oportunidadId,
      titulo: `Cobro ${numero} por ${dineroExacto(aMonto(t.total), r.moneda)} (recurrente: ${r.titulo}${r.cuotas ? `, ${periodo} de ${r.cuotas}` : ''})`,
    });
    const token = (await tx.documentoCobro.findUnique({ where: { id: doc.id }, select: { token: true } }))!.token;
    return {
      r,
      doc: { id: doc.id, numero, token, total: t.total, venceEn: localAUtc(venceDia, zona)! },
    };
  });
  if ('error' in creado) return { ok: false, error: creado.error ?? 'No se pudo emitir.' };
  const { r, doc } = creado;

  // 1) Tarjeta guardada: se cobra sola.
  if (r.cobroAutomatico && r.stripeCliente && r.stripeMetodo) {
    const { stripe } = await proveedoresActivos(empresaId);
    if (stripe) {
      const c = await cobrarTarjetaGuardada(stripe.claveSecreta, {
        monto: doc.total,
        moneda: r.moneda,
        cliente: r.stripeCliente,
        metodo: r.stripeMetodo,
        concepto: `${r.empresa.nombre} · ${doc.numero} · ${r.titulo}`,
        referencia: doc.id,
        clave: `olu-recurrente-${doc.id}`,
      });
      if (c.ok && c.estado === 'succeeded') {
        await registrarPago(empresaId, doc.id, { monto: doc.total / 100, metodo: 'STRIPE', idExterno: c.pagoId, referencia: `${r.tarjeta ?? 'Tarjeta guardada'} · cobro automático` });
        return { ok: true, documentoId: doc.id, aviso: `Cobro emitido y pagado con ${r.tarjeta ?? 'la tarjeta guardada'}.` };
      }
      if (c.ok) return { ok: true, documentoId: doc.id, aviso: 'Cobro emitido; Stripe está procesando el pago.' };
      await anotarError(empresaId, r.id, r.contactoId, `${doc.numero}: ${c.error}`);
      // Si la tarjeta falla, se manda el enlace para que pague de otra forma.
    } else {
      await anotarError(empresaId, r.id, r.contactoId, `${doc.numero}: Stripe ya no está conectado; no se pudo cobrar la tarjeta.`);
    }
  }

  // 2) Enlace por el canal elegido.
  if (!r.canalId) return { ok: true, documentoId: doc.id, aviso: 'Cobro emitido. No tiene canal: mándale el enlace desde el cobro.' };
  const enviado = await mandarEnlace(empresaId, r, doc, r.mensaje || MENSAJE_PREDETERMINADO);
  return enviado ? { ok: true, documentoId: doc.id, aviso: 'Cobro emitido y enviado.' } : { ok: true, documentoId: doc.id, aviso: 'Cobro emitido, pero el mensaje no salió (mira el error).' };
}

type Recurrente = { id: string; contactoId: string; canalId: string | null; plantilla: string; titulo: string; moneda: string; empresa: { nombre: string; zonaHoraria: string }; contacto: { nombres: string } };

async function mandarEnlace(empresaId: string, r: Recurrente, doc: { numero: string; token: string; total: number; venceEn: Date }, plantillaTexto: string): Promise<boolean> {
  if (!r.canalId) return false;
  const enlace = enlaceDocumento(doc.token);
  const monto = dineroExacto(aMonto(doc.total), r.moneda);
  const v = {
    nombre: r.contacto.nombres,
    empresa: r.empresa.nombre,
    monto,
    concepto: r.titulo,
    vence: fechaEn(doc.venceEn, r.empresa.zonaHoraria),
    enlace,
  };
  const e = await enviarAutomatico(
    empresaId,
    {
      contactoId: r.contactoId,
      canalId: r.canalId,
      texto: llenarMensaje(plantillaTexto, v),
      asunto: `Cobro ${doc.numero} de ${r.empresa.nombre}`,
      plantilla: r.plantilla,
      idioma: 'es',
    },
    { parametros: [v.nombre, monto, enlace] },
  );
  if (!e.ok) await anotarError(empresaId, r.id, r.contactoId, `${doc.numero}: no se envió el enlace (${e.error})`);
  return e.ok;
}

async function anotarError(empresaId: string, id: string, contactoId: string, error: string) {
  await comoEmpresa(empresaId, async (tx) => {
    await tx.cobroRecurrente.update({ where: { id }, data: { ultimoError: error.slice(0, 500) } });
    await registrarEvento({ empresaId, membresiaId: null }, tx, { contactoId, titulo: 'Problema con un cobro recurrente', detalle: error.slice(0, 500) });
  });
}

/** Cobros que vencieron sin pagarse: un aviso (disparador) y, si es recurrente con canal, un recordatorio. */
async function revisarVencidos(ahora: Date): Promise<number> {
  const vencidos = await comoSistema((tx) =>
    tx.documentoCobro.findMany({
      where: {
        tipo: 'COBRO',
        estado: { in: ['PENDIENTE', 'PARCIAL'] },
        vencidoAvisadoEn: null,
        // Una semana hacia atrás: al instalar no se avisan todos los viejos de golpe.
        venceEn: { lt: ahora, gte: new Date(ahora.getTime() - 7 * 86_400_000) },
      },
      select: { id: true, empresaId: true },
      take: 200,
    }),
  );
  let n = 0;
  for (const v of vencidos) {
    try {
      const d = await comoEmpresa(v.empresaId, async (tx) => {
        const marcado = await tx.documentoCobro.updateMany({ where: { id: v.id, vencidoAvisadoEn: null }, data: { vencidoAvisadoEn: ahora } });
        if (!marcado.count) return null;
        const doc = await tx.documentoCobro.findUnique({
          where: { id: v.id },
          include: {
            recurrente: { include: { empresa: { select: { nombre: true, zonaHoraria: true } }, contacto: { select: { nombres: true } } } },
          },
        });
        if (!doc) return null;
        await registrarEvento({ empresaId: v.empresaId, membresiaId: null }, tx, {
          contactoId: doc.contactoId,
          oportunidadId: doc.oportunidadId,
          titulo: `Venció sin pagarse el cobro ${numeroVisible('COBRO', doc.numero)}`,
        });
        return doc;
      });
      if (!d) continue;
      n++;
      const eventos: Evento[] = [{ tipo: 'COBRO_VENCIDO', contactoId: d.contactoId, documentoId: d.id, ...(d.oportunidadId ? { oportunidadId: d.oportunidadId } : {}) }];
      await emitir(v.empresaId, eventos).catch((e) => console.error('[recurrentes] automatizaciones', e));
      const r = d.recurrente;
      if (r?.canalId && r.estado !== 'CANCELADO') {
        const falta = centavos(aNumero(d.total)) - centavos(aNumero(d.pagado));
        await mandarEnlace(v.empresaId, r, { numero: numeroVisible('COBRO', d.numero), token: d.token, total: falta, venceEn: d.venceEn ?? ahora }, MENSAJE_RECORDATORIO);
      }
    } catch (e) {
      console.error('[recurrentes] vencido', v.id, e);
    }
  }
  return n;
}

let ultimaRevision = 0;

/** Cada pocos minutos: los cobros recurrentes que les toca salir y los cobros que vencieron. */
export async function procesarCobrosRecurrentes(ahora = new Date()): Promise<{ emitidos: number; vencidos: number }> {
  if (ahora.getTime() - ultimaRevision < 60_000) return { emitidos: 0, vencidos: 0 };
  ultimaRevision = ahora.getTime();
  const tocan = await comoSistema((tx) =>
    tx.cobroRecurrente.findMany({
      where: { estado: 'ACTIVO', proximoEn: { lte: ahora } },
      select: { id: true, empresaId: true },
      orderBy: { proximoEn: 'asc' },
      take: 100,
    }),
  );
  let emitidos = 0;
  for (const t of tocan) {
    try {
      const r = await emitirPeriodo(t.empresaId, t.id);
      if (r.ok) emitidos++;
      else if (r.error.includes('pago pendiente')) {
        // Cuenta bloqueada: se vuelve a mirar en 6 horas, sin perder el cobro.
        await comoEmpresa(t.empresaId, (tx) => tx.cobroRecurrente.update({ where: { id: t.id }, data: { proximoEn: new Date(ahora.getTime() + 6 * 3_600_000) } }));
      }
    } catch (e) {
      console.error('[recurrentes] emitir', t.id, e);
    }
  }
  return { emitidos, vencidos: await revisarVencidos(ahora) };
}
