// Reporte del periodo en CSV: una sección debajo de otra, para abrir en Excel.
// Con el mismo alcance que la página.

import { cargarContexto } from '@/lib/contexto.ts';
import { reporte } from '@/lib/datos/reportes.ts';
import { leerPeriodo, porcentaje } from '@/reportes/periodo.ts';
import { diaLocal } from '@/nucleo/fechas.ts';
import { escribirCsv } from '@/nucleo/csv.ts';

export const dynamic = 'force-dynamic';

export async function GET(pedido: Request) {
  const ctx = await cargarContexto();
  if (ctx.suscripcion.bloqueada) return new Response('Cuenta bloqueada', { status: 403 });
  const u = new URL(pedido.url).searchParams;
  const zona = ctx.empresa.zonaHoraria;
  const p = leerPeriodo({ p: u.get('p') ?? undefined, desde: u.get('desde') ?? undefined, hasta: u.get('hasta') ?? undefined }, diaLocal(new Date(), zona), zona);
  const r = await reporte(ctx, p);
  const pct = (a: number, b: number) => {
    const v = porcentaje(a, b);
    return v === null ? '' : `${v} %`;
  };
  const filas: unknown[][] = [
    [`Reporte de ${ctx.empresa.nombre}`, `${p.desdeDia} a ${p.hastaDia}`],
    [],
    ['Resumen', 'Este periodo', 'Periodo anterior'],
    ['Contactos nuevos', r.actual.contactos, r.previo.contactos],
    ['Oportunidades nuevas', r.actual.creadas, r.previo.creadas],
    ['Ganadas', r.actual.ganadas.cantidad, r.previo.ganadas.cantidad],
    ['Valor ganado', r.actual.ganadas.valor, r.previo.ganadas.valor],
    ['Perdidas', r.actual.perdidas, r.previo.perdidas],
    ['Ciclo de venta (días)', r.actual.cicloDias ?? '', r.previo.cicloDias ?? ''],
    ['Mensajes recibidos', r.actual.mensajes.recibidos, r.previo.mensajes.recibidos],
    ['Mensajes enviados', r.actual.mensajes.enviados, r.previo.mensajes.enviados],
    [],
    ['Fecha', 'Contactos nuevos', 'Ganadas', 'Valor ganado'],
    ...r.serie.map((s) => [s.clave, s.contactos, s.ganadas, s.valorGanado]),
    [],
    ['Origen', 'Contactos', 'Ya compraron', 'Conversión'],
    ...r.origenes.map((o) => [o.origen, o.contactos, o.clientes, pct(o.clientes, o.contactos)]),
    [],
    ['Embudo', 'Nuevas', 'Ganadas', 'Valor ganado', 'Perdidas', 'Tasa de cierre'],
    ...r.embudos.map((e) => [e.nombre, e.creadas, e.ganadas, e.valorGanado, e.perdidas, pct(e.ganadas, e.ganadas + e.perdidas)]),
    [],
    ['Persona', 'Contactos nuevos', 'Ganadas', 'Valor ganado', 'Perdidas', 'Tareas hechas', 'Llamadas y reuniones', 'Mensajes enviados'],
    ...r.equipo.map((f) => [f.nombre, f.contactos, f.ganadas, f.valorGanado, f.perdidas, f.tareas, f.llamadas, f.mensajes]),
  ];
  if (r.campanas?.length) {
    filas.push([], ['Campaña', 'Enviados', 'Entregados', 'Leídos', 'Respondieron', 'Bajas', 'Fallaron']);
    for (const c of r.campanas) filas.push([c.nombre, c.enviados, c.entregados, c.leidos, c.respondieron, c.bajas, c.fallidos]);
  }
  if (r.automatizaciones?.length) {
    filas.push([], ['Automatización', 'Empezaron', 'Terminaron', 'En curso', 'Se detuvieron', 'Fallaron']);
    for (const x of r.automatizaciones) filas.push([x.nombre, x.total, x.terminadas, x.enCurso, x.detenidas, x.fallidas]);
  }
  const separador = u.get('sep') === 'coma' ? ',' : ';';
  return new Response(escribirCsv(filas, separador), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="reporte-${p.desdeDia}-a-${p.hastaDia}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
