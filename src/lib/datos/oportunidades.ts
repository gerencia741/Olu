import 'server-only';
import type { Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, definicionesVisibles, entradaCampos, numero, responsablesAsignables, texto } from './comun.ts';
import { fusionar, leerValores, recortar } from '@/nucleo/campos.ts';
import type { ResultadoGuardar } from './contactos.ts';
import { historial, registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';

export interface Tarjeta {
  id: string;
  titulo: string;
  contacto: string;
  valor: number;
  responsable: string | null;
}

export interface Columna {
  id: string;
  nombre: string;
  tipo: string;
  probabilidad: number;
  total: number;
  tarjetas: Tarjeta[];
}

export async function tablero(ctx: Contexto, embudoId?: string) {
  return enEmpresa(ctx, async (tx) => {
    const embudos = await tx.embudo.findMany({ orderBy: { orden: 'asc' }, select: { id: true, nombre: true } });
    const actual = embudos.find((e) => e.id === embudoId) ?? embudos[0];
    if (!actual) return { embudos, actual: null, columnas: [] as Columna[] };

    const etapas = await tx.etapa.findMany({ where: { embudoId: actual.id }, orderBy: { orden: 'asc' } });
    const ops = await tx.oportunidad.findMany({
      where: { embudoId: actual.id, ...(await filtroResponsable(ctx, tx)) },
      include: {
        contacto: { select: { nombres: true, apellidos: true } },
        propietario: { select: { usuario: { select: { nombre: true } } } },
      },
      orderBy: { actualizadoEn: 'desc' },
    });

    const columnas: Columna[] = etapas.map((et) => {
      const tarjetas = ops
        .filter((o) => o.etapaId === et.id)
        .map((o) => ({
          id: o.id,
          titulo: o.titulo,
          contacto: `${o.contacto.nombres} ${o.contacto.apellidos}`.trim(),
          valor: numero(o.valor),
          responsable: o.propietario?.usuario.nombre ?? null,
        }));
      return {
        id: et.id,
        nombre: et.nombre,
        tipo: et.tipo,
        probabilidad: et.probabilidad,
        total: tarjetas.reduce((s, t) => s + t.valor, 0),
        tarjetas,
      };
    });
    return { embudos, actual, columnas };
  });
}

/** Lo que necesita el formulario: etapas, contactos, productos, campos, responsables. */
async function opcionesFormulario(ctx: Contexto, tx: Tx) {
  const [embudos, contactos, productos] = await Promise.all([
    tx.embudo.findMany({
      orderBy: { orden: 'asc' },
      select: { id: true, nombre: true, etapas: { orderBy: { orden: 'asc' }, select: { id: true, nombre: true } } },
    }),
    tx.contacto.findMany({
      where: await filtroResponsable(ctx, tx),
      select: { id: true, nombres: true, apellidos: true, propietarioId: true },
      orderBy: { nombres: 'asc' },
      take: 500,
    }),
    tx.producto.findMany({ where: { activo: true }, select: { id: true, nombre: true, precio: true }, orderBy: { nombre: 'asc' } }),
  ]);
  return {
    embudos,
    contactos: contactos.map((c) => ({ id: c.id, nombre: `${c.nombres} ${c.apellidos}`.trim(), propietarioId: c.propietarioId })),
    productos: productos.map((p) => ({ id: p.id, nombre: p.nombre, precio: numero(p.precio) })),
    defs: await definicionesVisibles(ctx, tx, 'OPORTUNIDAD'),
    responsables: await responsablesAsignables(ctx, tx),
  };
}

export async function datosNuevaOportunidad(ctx: Contexto) {
  return enEmpresa(ctx, (tx) => opcionesFormulario(ctx, tx));
}

export async function cargarOportunidad(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const o = await tx.oportunidad.findUnique({
      where: { id },
      include: {
        contacto: { select: { id: true, nombres: true, apellidos: true } },
        etapa: { select: { nombre: true } },
        lineas: { include: { producto: { select: { nombre: true } } } },
      },
    });
    if (!o || !(await alcanzaA(ctx, tx, o.propietarioId))) return null;
    const opciones = await opcionesFormulario(ctx, tx);
    return {
      ...opciones,
      actividades: await historial(ctx, tx, { oportunidadId: id }),
      oportunidad: {
        id: o.id,
        titulo: o.titulo,
        contactoId: o.contactoId,
        contacto: `${o.contacto.nombres} ${o.contacto.apellidos}`.trim(),
        etapaId: o.etapaId,
        etapa: o.etapa.nombre,
        estado: o.estado,
        propietarioId: o.propietarioId,
        valor: numero(o.valor),
        cierreEstimado: o.cierreEstimado?.toISOString().slice(0, 10) ?? '',
        motivoPerdida: o.motivoPerdida ?? '',
        campos: recortar(o.campos, opciones.defs),
        lineas: o.lineas.map((l) => ({
          productoId: l.productoId,
          producto: l.producto.nombre,
          cantidad: l.cantidad,
          precioUnitario: numero(l.precioUnitario),
        })),
      },
    };
  });
}

export async function guardarOportunidad(ctx: Contexto, id: string | null, datos: FormData): Promise<ResultadoGuardar> {
  const titulo = texto(datos, 'titulo');
  if (!titulo) return { error: 'Escribe un título' };

  const eventos: Evento[] = [];
  const r = await enEmpresa(ctx, async (tx): Promise<ResultadoGuardar> => {
    const contacto = await tx.contacto.findUnique({ where: { id: texto(datos, 'contactoId') } });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'Elige un contacto' };

    const etapa = await tx.etapa.findUnique({ where: { id: texto(datos, 'etapaId') } });
    if (!etapa) return { error: 'Elige una etapa' };

    const defs = await definicionesVisibles(ctx, tx, 'OPORTUNIDAD');
    const { valores, errores } = leerValores(defs, entradaCampos(datos));
    if (Object.keys(errores).length) return { error: Object.values(errores).join('. ') };

    // Productos: filas producto[i] + cantidad[i]. El precio se toma del catalogo.
    const ids = datos.getAll('producto').map(String);
    const cantidades = datos.getAll('cantidad').map((c) => Math.max(1, Math.floor(Number(c) || 1)));
    const catalogo = await tx.producto.findMany({ where: { id: { in: ids.filter(Boolean) } } });
    const lineas = ids
      .map((pid, i) => ({ p: catalogo.find((c) => c.id === pid), cantidad: cantidades[i] ?? 1 }))
      .filter((l): l is { p: (typeof catalogo)[number]; cantidad: number } => !!l.p)
      .map((l) => ({ empresaId: ctx.empresaId, productoId: l.p.id, cantidad: l.cantidad, precioUnitario: l.p.precio }));

    const valorEscrito = texto(datos, 'valor');
    const valor = valorEscrito
      ? Number(valorEscrito.replace(',', '.'))
      : lineas.reduce((s, l) => s + numero(l.precioUnitario) * l.cantidad, 0);
    if (!Number.isFinite(valor) || valor < 0) return { error: 'El valor debe ser un número positivo' };

    const asignables = await responsablesAsignables(ctx, tx);
    const pedido = texto(datos, 'propietarioId');
    const propietarioId = asignables.some((r) => r.id === pedido) ? pedido : ctx.membresiaId;
    const cierre = texto(datos, 'cierreEstimado');

    const base = {
      titulo,
      contactoId: contacto.id,
      embudoId: etapa.embudoId,
      etapaId: etapa.id,
      estado: etapa.tipo,
      propietarioId,
      valor,
      cierreEstimado: cierre ? new Date(cierre) : null,
      motivoPerdida: etapa.tipo === 'PERDIDA' ? texto(datos, 'motivoPerdida') || null : null,
    };

    if (!id) {
      const o = await tx.oportunidad.create({
        data: {
          ...base,
          empresaId: ctx.empresaId,
          campos: valores,
          cerradaEn: etapa.tipo === 'ABIERTA' ? null : new Date(),
          lineas: { create: lineas },
        },
      });
      await registrarEvento(ctx, tx, {
        contactoId: contacto.id,
        oportunidadId: o.id,
        titulo: `Oportunidad creada en "${etapa.nombre}"`,
        detalle: o.titulo,
      });
      eventos.push({ tipo: 'OPORTUNIDAD_EN_ETAPA', contactoId: contacto.id, oportunidadId: o.id, etapaId: etapa.id });
      return { id: o.id };
    }

    const actual = await tx.oportunidad.findUnique({ where: { id } });
    if (!actual || !(await alcanzaA(ctx, tx, actual.propietarioId))) return { error: 'No encontrada' };
    await tx.oportunidadProducto.deleteMany({ where: { oportunidadId: id } });
    await tx.oportunidad.update({
      where: { id },
      data: {
        ...base,
        campos: fusionar(actual.campos, valores, defs),
        cerradaEn: cerradaEn(actual.estado, etapa.tipo, actual.cerradaEn),
        lineas: { create: lineas },
      },
    });
    if (actual.etapaId !== etapa.id) {
      await eventoCambioEtapa(ctx, tx, actual, etapa, base.motivoPerdida);
      eventos.push({ tipo: 'OPORTUNIDAD_EN_ETAPA', contactoId: contacto.id, oportunidadId: id, etapaId: etapa.id });
    }
    return { id };
  });
  await emitir(ctx.empresaId, eventos);
  return r;
}

/** Deja en el historial el paso de una etapa a otra, y si se gano o perdio. */
async function eventoCambioEtapa(
  ctx: { empresaId: string; membresiaId: string | null },
  tx: Tx,
  o: { id: string; contactoId: string; etapaId: string; titulo: string },
  nueva: { nombre: string; tipo: string },
  motivoPerdida?: string | null,
) {
  const anterior = await tx.etapa.findUnique({ where: { id: o.etapaId }, select: { nombre: true } });
  const titulo =
    nueva.tipo === 'GANADA'
      ? `Ganada: ${nueva.nombre}`
      : nueva.tipo === 'PERDIDA'
        ? `Perdida: ${nueva.nombre}`
        : `${anterior?.nombre ?? '?'} → ${nueva.nombre}`;
  await registrarEvento(ctx, tx, {
    contactoId: o.contactoId,
    oportunidadId: o.id,
    titulo,
    // La oportunidad ya queda enlazada; aquí solo lo que no se ve en otro lado.
    detalle: motivoPerdida ? `Motivo: ${motivoPerdida}` : null,
  });
}

function cerradaEn(antes: string, ahora: string, fecha: Date | null): Date | null {
  if (ahora === 'ABIERTA') return null;
  return antes === 'ABIERTA' ? new Date() : fecha;
}

/** Arrastrar una tarjeta a otra columna del tablero. */
export async function moverOportunidad(ctx: Contexto, id: string, etapaId: string): Promise<boolean> {
  const eventos: Evento[] = [];
  const ok = await enEmpresa(ctx, async (tx) => {
    const o = await tx.oportunidad.findUnique({ where: { id } });
    const etapa = await tx.etapa.findUnique({ where: { id: etapaId } });
    if (!o || !etapa || etapa.embudoId !== o.embudoId) return false;
    if (!(await alcanzaA(ctx, tx, o.propietarioId))) return false;
    await tx.oportunidad.update({
      where: { id },
      data: { etapaId, estado: etapa.tipo, cerradaEn: cerradaEn(o.estado, etapa.tipo, o.cerradaEn) },
    });
    if (o.etapaId !== etapaId) {
      await eventoCambioEtapa(ctx, tx, o, etapa);
      eventos.push({ tipo: 'OPORTUNIDAD_EN_ETAPA', contactoId: o.contactoId, oportunidadId: id, etapaId });
    }
    return true;
  });
  await emitir(ctx.empresaId, eventos);
  return ok;
}

export async function eliminarOportunidad(ctx: Contexto, id: string): Promise<boolean> {
  if (!puede(ctx, 'ELIMINAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const o = await tx.oportunidad.findUnique({ where: { id } });
    if (!o || !(await alcanzaA(ctx, tx, o.propietarioId))) return false;
    await tx.oportunidad.delete({ where: { id } });
    await auditar(ctx, tx, 'OPORTUNIDAD_ELIMINADA', 'Oportunidad', id, o.titulo);
    return true;
  });
}

/** Resumen para la pantalla de inicio. */
export async function resumen(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const filtro = await filtroResponsable(ctx, tx);
    const inicioMes = new Date();
    inicioMes.setUTCDate(1);
    inicioMes.setUTCHours(0, 0, 0, 0);

    const [contactos, abiertas, ganadasMes, etapas] = await Promise.all([
      tx.contacto.count({ where: filtro }),
      tx.oportunidad.aggregate({ where: { ...filtro, estado: 'ABIERTA' }, _count: true, _sum: { valor: true } }),
      tx.oportunidad.aggregate({
        where: { ...filtro, estado: 'GANADA', cerradaEn: { gte: inicioMes } },
        _count: true,
        _sum: { valor: true },
      }),
      tx.etapa.findMany({
        where: { tipo: 'ABIERTA' },
        include: { embudo: { select: { nombre: true, orden: true } } },
        orderBy: [{ embudo: { orden: 'asc' } }, { orden: 'asc' }],
      }),
    ]);

    const porEtapa = await tx.oportunidad.groupBy({
      by: ['etapaId'],
      where: { ...filtro, estado: 'ABIERTA' },
      _count: true,
      _sum: { valor: true },
    });

    const pronostico = etapas.reduce((s, e) => {
      const g = porEtapa.find((p) => p.etapaId === e.id);
      return s + numero(g?._sum.valor) * (e.probabilidad / 100);
    }, 0);

    return {
      contactos,
      abiertas: { cantidad: abiertas._count, valor: numero(abiertas._sum.valor) },
      ganadasMes: { cantidad: ganadasMes._count, valor: numero(ganadasMes._sum.valor) },
      pronostico,
      etapas: etapas.map((e) => {
        const g = porEtapa.find((p) => p.etapaId === e.id);
        return {
          embudo: e.embudo.nombre,
          nombre: e.nombre,
          probabilidad: e.probabilidad,
          cantidad: g?._count ?? 0,
          valor: numero(g?._sum.valor),
        };
      }),
    };
  });
}

/**
 * Mueve una oportunidad desde una automatización (sin persona detrás).
 * Devuelve el evento a emitir si cambió de etapa, o un error en palabras.
 */
export async function moverPorAutomatizacion(
  tx: Tx,
  empresaId: string,
  oportunidadId: string,
  etapaId: string,
): Promise<{ error: string } | { evento: Evento | null }> {
  const o = await tx.oportunidad.findUnique({ where: { id: oportunidadId } });
  const etapa = await tx.etapa.findUnique({ where: { id: etapaId } });
  if (!o) return { error: 'La oportunidad ya no existe.' };
  if (!etapa) return { error: 'La etapa ya no existe.' };
  if (etapa.embudoId !== o.embudoId) return { error: 'La etapa es de otro embudo.' };
  if (o.etapaId === etapaId) return { evento: null };
  await tx.oportunidad.update({
    where: { id: oportunidadId },
    data: { etapaId, estado: etapa.tipo, cerradaEn: cerradaEn(o.estado, etapa.tipo, o.cerradaEn) },
  });
  await eventoCambioEtapa({ empresaId, membresiaId: null }, tx, o, etapa);
  return { evento: { tipo: 'OPORTUNIDAD_EN_ETAPA', contactoId: o.contactoId, oportunidadId, etapaId } };
}
