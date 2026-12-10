import 'server-only';
import { Prisma } from '@prisma/client';
import type { Tx } from '../db.ts';
import { enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { numero } from './comun.ts';
import { cubetasDe, periodoAnterior, type Periodo } from '@/reportes/periodo.ts';
import { cobradoEnPeriodo } from './cobros.ts';

// Reportes: qué pasó en un periodo. Todo respeta el alcance del rol (cada
// quien ve los números de sus contactos, de su equipo o de toda la empresa).
// Campañas y automatizaciones solo aparecen a quien las maneja. Nada de
// comisiones: eso vive en su propia sección, con su propio permiso.

type Alcance = string[] | null;

async function alcanceDe(ctx: Contexto, tx: Tx): Promise<Alcance> {
  const f = await filtroResponsable(ctx, tx);
  if (!f.propietarioId) return null;
  return typeof f.propietarioId === 'string' ? [f.propietarioId] : f.propietarioId.in;
}

/** Condición SQL sobre la columna del responsable (nombre fijo, nunca del usuario). */
function sqlAlcance(columna: string, a: Alcance): Prisma.Sql {
  return a ? Prisma.sql`AND ${Prisma.raw(columna)} = ANY(${a})` : Prisma.empty;
}

function whereAlcance(a: Alcance) {
  return a ? { propietarioId: { in: a } } : {};
}

async function totales(tx: Tx, p: Periodo, a: Alcance) {
  const rango = { gte: p.desde, lt: p.hasta };
  const [contactos, creadas, ganadas, perdidas, ciclo, recibidos, enviados] = await Promise.all([
    tx.contacto.count({ where: { ...whereAlcance(a), creadoEn: rango } }),
    tx.oportunidad.count({ where: { ...whereAlcance(a), creadoEn: rango } }),
    tx.oportunidad.aggregate({ where: { ...whereAlcance(a), estado: 'GANADA', cerradaEn: rango }, _count: true, _sum: { valor: true } }),
    tx.oportunidad.count({ where: { ...whereAlcance(a), estado: 'PERDIDA', cerradaEn: rango } }),
    tx.$queryRaw<{ dias: number | null }[]>`
      SELECT avg(EXTRACT(EPOCH FROM ("cerradaEn" - "creadoEn")) / 86400)::float AS dias
      FROM "Oportunidad"
      WHERE "estado" = 'GANADA' AND "cerradaEn" >= ${p.desde} AND "cerradaEn" < ${p.hasta} ${sqlAlcance('"propietarioId"', a)}`,
    tx.mensaje.count({ where: { sentido: 'ENTRANTE', creadoEn: rango, conversacion: { contacto: whereAlcance(a) } } }),
    tx.mensaje.count({ where: { sentido: 'SALIENTE', creadoEn: rango, conversacion: { contacto: whereAlcance(a) } } }),
  ]);
  return {
    contactos,
    creadas,
    ganadas: { cantidad: ganadas._count, valor: numero(ganadas._sum.valor) },
    perdidas,
    cicloDias: ciclo[0]?.dias == null ? null : Math.round(ciclo[0].dias),
    mensajes: { recibidos, enviados },
  };
}

async function serie(tx: Tx, p: Periodo, a: Alcance, zona: string) {
  const [contactos, ganadas] = await Promise.all([
    tx.$queryRaw<{ k: string; n: number }[]>`
      SELECT to_char(date_trunc(${p.cubeta}, ("creadoEn" AT TIME ZONE 'UTC') AT TIME ZONE ${zona}), 'YYYY-MM-DD') AS k, count(*)::int AS n
      FROM "Contacto"
      WHERE "creadoEn" >= ${p.desde} AND "creadoEn" < ${p.hasta} ${sqlAlcance('"propietarioId"', a)}
      GROUP BY 1`,
    tx.$queryRaw<{ k: string; n: number; valor: number }[]>`
      SELECT to_char(date_trunc(${p.cubeta}, ("cerradaEn" AT TIME ZONE 'UTC') AT TIME ZONE ${zona}), 'YYYY-MM-DD') AS k,
             count(*)::int AS n, coalesce(sum("valor"), 0)::float AS valor
      FROM "Oportunidad"
      WHERE "estado" = 'GANADA' AND "cerradaEn" >= ${p.desde} AND "cerradaEn" < ${p.hasta} ${sqlAlcance('"propietarioId"', a)}
      GROUP BY 1`,
  ]);
  return cubetasDe(p).map((c) => ({
    ...c,
    contactos: contactos.find((x) => x.k === c.clave)?.n ?? 0,
    ganadas: ganadas.find((x) => x.k === c.clave)?.n ?? 0,
    valorGanado: ganadas.find((x) => x.k === c.clave)?.valor ?? 0,
  }));
}

async function porOrigen(tx: Tx, p: Periodo, a: Alcance) {
  const base = { ...whereAlcance(a), creadoEn: { gte: p.desde, lt: p.hasta } };
  const [todos, conVenta] = await Promise.all([
    tx.contacto.groupBy({ by: ['origen'], where: base, _count: true }),
    tx.contacto.groupBy({ by: ['origen'], where: { ...base, oportunidades: { some: { estado: 'GANADA' } } }, _count: true }),
  ]);
  return todos
    .map((o) => ({ origen: o.origen?.trim() || 'Sin origen', contactos: o._count, clientes: conVenta.find((v) => v.origen === o.origen)?._count ?? 0 }))
    .sort((x, y) => y.contactos - x.contactos);
}

async function porEmbudo(tx: Tx, p: Periodo, a: Alcance) {
  const rango = { gte: p.desde, lt: p.hasta };
  const [embudos, creadas, cerradas, motivos] = await Promise.all([
    tx.embudo.findMany({ select: { id: true, nombre: true }, orderBy: { orden: 'asc' } }),
    tx.oportunidad.groupBy({ by: ['embudoId'], where: { ...whereAlcance(a), creadoEn: rango }, _count: true, _sum: { valor: true } }),
    tx.oportunidad.groupBy({
      by: ['embudoId', 'estado'],
      where: { ...whereAlcance(a), estado: { in: ['GANADA', 'PERDIDA'] }, cerradaEn: rango },
      _count: true,
      _sum: { valor: true },
    }),
    tx.oportunidad.groupBy({
      by: ['embudoId', 'motivoPerdida'],
      where: { ...whereAlcance(a), estado: 'PERDIDA', cerradaEn: rango },
      _count: true,
    }),
  ]);
  return embudos
    .map((e) => {
      const g = cerradas.find((c) => c.embudoId === e.id && c.estado === 'GANADA');
      const l = cerradas.find((c) => c.embudoId === e.id && c.estado === 'PERDIDA');
      const c = creadas.find((x) => x.embudoId === e.id);
      return {
        id: e.id,
        nombre: e.nombre,
        creadas: c?._count ?? 0,
        valorCreado: numero(c?._sum.valor),
        ganadas: g?._count ?? 0,
        valorGanado: numero(g?._sum.valor),
        perdidas: l?._count ?? 0,
        motivos: motivos
          .filter((m) => m.embudoId === e.id)
          .map((m) => ({ motivo: m.motivoPerdida?.trim() || 'Sin motivo', cantidad: m._count }))
          .sort((x, y) => y.cantidad - x.cantidad)
          .slice(0, 5),
      };
    })
    .filter((e) => e.creadas || e.ganadas || e.perdidas);
}

async function porPersona(tx: Tx, p: Periodo, a: Alcance) {
  const rango = { gte: p.desde, lt: p.hasta };
  const quienes = a ? { in: a } : undefined;
  const [personas, contactos, ganadas, perdidas, tareas, contactosHechos, mensajes] = await Promise.all([
    tx.membresia.findMany({ where: a ? { id: { in: a } } : {}, select: { id: true, activo: true, usuario: { select: { nombre: true } } } }),
    tx.contacto.groupBy({ by: ['propietarioId'], where: { propietarioId: quienes ?? { not: null }, creadoEn: rango }, _count: true }),
    tx.oportunidad.groupBy({
      by: ['propietarioId'],
      where: { propietarioId: quienes ?? { not: null }, estado: 'GANADA', cerradaEn: rango },
      _count: true,
      _sum: { valor: true },
    }),
    tx.oportunidad.groupBy({ by: ['propietarioId'], where: { propietarioId: quienes ?? { not: null }, estado: 'PERDIDA', cerradaEn: rango }, _count: true }),
    tx.actividad.groupBy({ by: ['asignadoId'], where: { asignadoId: quienes ?? { not: null }, tipo: 'TAREA', completadaEn: rango }, _count: true }),
    tx.actividad.groupBy({ by: ['autorId'], where: { autorId: quienes ?? { not: null }, tipo: { in: ['LLAMADA', 'REUNION'] }, creadoEn: rango }, _count: true }),
    tx.mensaje.groupBy({ by: ['autorId'], where: { autorId: quienes ?? { not: null }, sentido: 'SALIENTE', creadoEn: rango }, _count: true }),
  ]);
  return personas
    .map((m) => {
      const g = ganadas.find((x) => x.propietarioId === m.id);
      return {
        id: m.id,
        nombre: m.usuario.nombre,
        activo: m.activo,
        contactos: contactos.find((x) => x.propietarioId === m.id)?._count ?? 0,
        ganadas: g?._count ?? 0,
        valorGanado: numero(g?._sum.valor),
        perdidas: perdidas.find((x) => x.propietarioId === m.id)?._count ?? 0,
        tareas: tareas.find((x) => x.asignadoId === m.id)?._count ?? 0,
        llamadas: contactosHechos.find((x) => x.autorId === m.id)?._count ?? 0,
        mensajes: mensajes.find((x) => x.autorId === m.id)?._count ?? 0,
      };
    })
    .filter((f) => f.activo || f.contactos || f.ganadas || f.perdidas || f.tareas || f.llamadas || f.mensajes)
    .sort((x, y) => y.valorGanado - x.valorGanado || y.ganadas - x.ganadas || x.nombre.localeCompare(y.nombre));
}

async function porCanal(tx: Tx, p: Periodo, a: Alcance) {
  return tx.$queryRaw<{ canal: string; tipo: string; recibidos: number; enviados: number; fallidos: number }[]>`
    SELECT ca."nombre" AS canal, ca."tipo" AS tipo,
           count(*) FILTER (WHERE m."sentido" = 'ENTRANTE')::int AS recibidos,
           count(*) FILTER (WHERE m."sentido" = 'SALIENTE')::int AS enviados,
           count(*) FILTER (WHERE m."estado" = 'FALLIDO')::int AS fallidos
    FROM "Mensaje" m
    JOIN "Conversacion" v ON v."id" = m."conversacionId"
    JOIN "Canal" ca ON ca."id" = v."canalId"
    JOIN "Contacto" ct ON ct."id" = v."contactoId"
    WHERE m."creadoEn" >= ${p.desde} AND m."creadoEn" < ${p.hasta} ${sqlAlcance('ct."propietarioId"', a)}
    GROUP BY 1, 2
    ORDER BY 3 DESC, 4 DESC`;
}

async function campanas(tx: Tx, p: Periodo) {
  const lista = await tx.campana.findMany({
    where: { iniciadaEn: { gte: p.desde, lt: p.hasta } },
    select: { id: true, nombre: true, estado: true, iniciadaEn: true, canal: { select: { tipo: true } } },
    orderBy: { iniciadaEn: 'desc' },
    take: 50,
  });
  if (!lista.length) return [];
  const ids = lista.map((c) => c.id);
  const cuentas = await tx.$queryRaw<
    { id: string; total: number; enviados: number; fallidos: number; entregados: number; leidos: number; respondieron: number; bajas: number }[]
  >`
    SELECT d."campanaId" AS id, count(*)::int AS total,
           count(*) FILTER (WHERE d."estado" = 'ENVIADO')::int AS enviados,
           count(*) FILTER (WHERE d."estado" = 'FALLIDO')::int AS fallidos,
           count(*) FILTER (WHERE m."estado" IN ('ENTREGADO', 'LEIDO'))::int AS entregados,
           count(*) FILTER (WHERE m."estado" = 'LEIDO')::int AS leidos,
           count(*) FILTER (WHERE d."respondioEn" IS NOT NULL)::int AS respondieron,
           count(*) FILTER (WHERE d."bajaEn" IS NOT NULL)::int AS bajas
    FROM "DestinatarioCampana" d
    LEFT JOIN "Mensaje" m ON m."id" = d."mensajeId"
    WHERE d."campanaId" = ANY(${ids})
    GROUP BY 1`;
  return lista.map((c) => {
    const x = cuentas.find((k) => k.id === c.id);
    return {
      id: c.id,
      nombre: c.nombre,
      estado: c.estado,
      tipo: c.canal.tipo,
      iniciadaEn: c.iniciadaEn,
      total: x?.total ?? 0,
      enviados: x?.enviados ?? 0,
      fallidos: x?.fallidos ?? 0,
      entregados: x?.entregados ?? 0,
      leidos: x?.leidos ?? 0,
      respondieron: x?.respondieron ?? 0,
      bajas: x?.bajas ?? 0,
    };
  });
}

async function automatizaciones(tx: Tx, p: Periodo) {
  const [lista, cuentas] = await Promise.all([
    tx.automatizacion.findMany({ select: { id: true, nombre: true, activa: true } }),
    tx.ejecucionAutomatizacion.groupBy({ by: ['automatizacionId', 'estado'], where: { creadoEn: { gte: p.desde, lt: p.hasta } }, _count: true }),
  ]);
  return lista
    .map((a) => {
      const de = (e: string) => cuentas.find((c) => c.automatizacionId === a.id && c.estado === e)?._count ?? 0;
      const total = cuentas.filter((c) => c.automatizacionId === a.id).reduce((s, c) => s + c._count, 0);
      return { id: a.id, nombre: a.nombre, activa: a.activa, total, terminadas: de('TERMINADA'), enCurso: de('EN_CURSO') + de('ESPERANDO'), fallidas: de('FALLIDA'), detenidas: de('DETENIDA') };
    })
    .filter((a) => a.total > 0)
    .sort((x, y) => y.total - x.total);
}

export async function reporte(ctx: Contexto, p: Periodo) {
  const zona = ctx.empresa.zonaHoraria;
  const anterior = periodoAnterior(p, zona);
  return enEmpresa(ctx, async (tx) => {
    const a = await alcanceDe(ctx, tx);
    const [actual, previo, tiempo, origenes, embudos, equipo, canales, deCampanas, deAutomatizaciones, cobrado, cobradoAntes] = await Promise.all([
      totales(tx, p, a),
      totales(tx, anterior, a),
      serie(tx, p, a, zona),
      porOrigen(tx, p, a),
      porEmbudo(tx, p, a),
      porPersona(tx, p, a),
      porCanal(tx, p, a),
      puede(ctx, 'CAMPANAS') ? campanas(tx, p) : null,
      puede(ctx, 'CONFIGURAR') ? automatizaciones(tx, p) : null,
      puede(ctx, 'COBROS') ? cobradoEnPeriodo(tx, p.desde, p.hasta, a) : null,
      puede(ctx, 'COBROS') ? cobradoEnPeriodo(tx, anterior.desde, anterior.hasta, a) : null,
    ]);
    return {
      anterior,
      actual,
      previo,
      serie: tiempo,
      origenes,
      embudos,
      equipo,
      canales,
      campanas: deCampanas,
      automatizaciones: deAutomatizaciones,
      cobros: cobrado && cobradoAntes ? { actual: cobrado, previo: cobradoAntes } : null,
    };
  });
}

export type Reporte = Awaited<ReturnType<typeof reporte>>;
