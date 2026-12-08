import 'server-only';
import type { Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { responsablesAsignables, texto } from './comun.ts';
import { localAUtc, utcALocal } from '@/nucleo/fechas.ts';

export const TIPOS_ACTIVIDAD = {
  NOTA: 'Nota',
  TAREA: 'Tarea',
  LLAMADA: 'Llamada',
  REUNION: 'Reunión',
} as const;
export type TipoActividad = keyof typeof TIPOS_ACTIVIDAD;

function esTipo(v: string): v is TipoActividad {
  return v in TIPOS_ACTIVIDAD;
}

export interface VistaActividad {
  id: string;
  tipo: TipoActividad | 'SISTEMA';
  titulo: string;
  detalle: string | null;
  autor: string | null;
  asignado: string | null;
  fecha: Date | null;
  completadaEn: Date | null;
  creadoEn: Date;
  oportunidad: { id: string; titulo: string } | null;
  /** Puede marcarla, desmarcarla o borrarla quien la ve. */
  puedeCompletar: boolean;
  puedeBorrar: boolean;
}

/**
 * Deja constancia de algo que paso (contacto creado, cambio de etapa,
 * cierre...). Lo llaman las funciones que guardan, dentro de su transaccion.
 */
export async function registrarEvento(
  ctx: { empresaId: string; membresiaId: string | null },
  tx: Tx,
  d: { contactoId: string; oportunidadId?: string | null; titulo: string; detalle?: string | null },
) {
  await tx.actividad.create({
    data: {
      empresaId: ctx.empresaId,
      tipo: 'SISTEMA',
      titulo: d.titulo,
      detalle: d.detalle ?? null,
      contactoId: d.contactoId,
      oportunidadId: d.oportunidadId ?? null,
      autorId: ctx.membresiaId,
    },
  });
}

const INCLUIR = {
  autor: { select: { usuario: { select: { nombre: true } } } },
  asignado: { select: { usuario: { select: { nombre: true } } } },
  oportunidad: { select: { id: true, titulo: true } },
} as const;

type FilaActividad = Awaited<ReturnType<Tx['actividad']['findMany']>>[number] & {
  autor: { usuario: { nombre: string } } | null;
  asignado: { usuario: { nombre: string } } | null;
  oportunidad: { id: string; titulo: string } | null;
};

function aVista(ctx: Contexto, a: FilaActividad): VistaActividad {
  const sistema = a.tipo === 'SISTEMA';
  return {
    id: a.id,
    tipo: sistema ? 'SISTEMA' : esTipo(a.tipo) ? a.tipo : 'NOTA',
    titulo: a.titulo,
    detalle: a.detalle,
    autor: a.autor?.usuario.nombre ?? null,
    asignado: a.asignado?.usuario.nombre ?? null,
    fecha: a.fecha,
    completadaEn: a.completadaEn,
    creadoEn: a.creadoEn,
    oportunidad: a.oportunidad,
    puedeCompletar: a.tipo === 'TAREA',
    // El historial automatico no se borra: es el rastro de lo que paso.
    puedeBorrar: !sistema && (a.autorId === ctx.membresiaId || puede(ctx, 'ELIMINAR')),
  };
}

/** Historial de un contacto (incluye lo de sus oportunidades) o de una oportunidad. */
export async function historial(
  ctx: Contexto,
  tx: Tx,
  de: { contactoId: string } | { oportunidadId: string },
): Promise<VistaActividad[]> {
  const filas = await tx.actividad.findMany({
    where: de,
    include: INCLUIR,
    // Tareas pendientes arriba; despues lo mas reciente.
    orderBy: [{ creadoEn: 'desc' }],
    take: 200,
  });
  const vistas = filas.map((a) => aVista(ctx, a));
  const pendientes = vistas.filter((v) => v.tipo === 'TAREA' && !v.completadaEn);
  const resto = vistas.filter((v) => !(v.tipo === 'TAREA' && !v.completadaEn));
  pendientes.sort((a, b) => (a.fecha?.getTime() ?? Infinity) - (b.fecha?.getTime() ?? Infinity));
  return [...pendientes, ...resto];
}

export type Resultado = { error?: string; ok?: string };

export async function crearActividad(ctx: Contexto, datos: FormData): Promise<Resultado> {
  const tipo = texto(datos, 'tipo');
  if (!esTipo(tipo)) return { error: 'Tipo de actividad inválido' };
  const detalle = texto(datos, 'detalle') || null;
  let titulo = texto(datos, 'titulo');
  if (!titulo && detalle) titulo = detalle.split('\n')[0].slice(0, 80);
  if (!titulo) return { error: tipo === 'NOTA' ? 'Escribe la nota' : 'Escribe un título' };

  const fechaTexto = texto(datos, 'fecha');
  const fecha = fechaTexto ? localAUtc(fechaTexto, ctx.empresa.zonaHoraria) : null;
  if (fechaTexto && !fecha) return { error: 'Fecha inválida' };

  return enEmpresa(ctx, async (tx) => {
    const contacto = await tx.contacto.findUnique({ where: { id: texto(datos, 'contactoId') } });
    if (!contacto || !(await alcanzaA(ctx, tx, contacto.propietarioId))) return { error: 'Contacto no encontrado' };

    const oportunidadId = texto(datos, 'oportunidadId') || null;
    if (oportunidadId) {
      const o = await tx.oportunidad.findUnique({ where: { id: oportunidadId } });
      if (!o || o.contactoId !== contacto.id) return { error: 'Oportunidad inválida' };
    }

    // Una tarea se asigna a alguien que el usuario puede ver; por defecto, a si mismo.
    let asignadoId: string | null = null;
    if (tipo === 'TAREA') {
      const pedido = texto(datos, 'asignadoId');
      const asignables = await responsablesAsignables(ctx, tx);
      asignadoId = asignables.some((r) => r.id === pedido) ? pedido : ctx.membresiaId;
    }

    await tx.actividad.create({
      data: {
        empresaId: ctx.empresaId,
        tipo,
        titulo,
        detalle,
        contactoId: contacto.id,
        oportunidadId,
        autorId: ctx.membresiaId,
        asignadoId,
        fecha,
      },
    });
    // Tocar el contacto lo sube en la lista de "actualizados recientemente".
    await tx.contacto.update({ where: { id: contacto.id }, data: { actualizadoEn: new Date() } });
    return { ok: `${TIPOS_ACTIVIDAD[tipo]} guardada` };
  });
}

/** Una actividad que el usuario puede tocar: la ve por su contacto o es suya. */
async function alcanzable(ctx: Contexto, tx: Tx, id: string) {
  const a = await tx.actividad.findUnique({ where: { id }, include: { contacto: { select: { propietarioId: true } } } });
  if (!a) return null;
  if (a.asignadoId === ctx.membresiaId || a.autorId === ctx.membresiaId) return a;
  return (await alcanzaA(ctx, tx, a.contacto.propietarioId)) ? a : null;
}

export async function marcarTarea(ctx: Contexto, id: string, hecha: boolean): Promise<boolean> {
  return enEmpresa(ctx, async (tx) => {
    const a = await alcanzable(ctx, tx, id);
    if (!a || a.tipo !== 'TAREA') return false;
    await tx.actividad.update({ where: { id }, data: { completadaEn: hecha ? new Date() : null } });
    return true;
  });
}

export async function eliminarActividad(ctx: Contexto, id: string): Promise<boolean> {
  return enEmpresa(ctx, async (tx) => {
    const a = await alcanzable(ctx, tx, id);
    if (!a || a.tipo === 'SISTEMA') return false;
    if (a.autorId !== ctx.membresiaId && !puede(ctx, 'ELIMINAR')) return false;
    await tx.actividad.delete({ where: { id } });
    return true;
  });
}

export interface VistaTarea extends VistaActividad {
  contacto: { id: string; nombre: string };
}

/**
 * Tareas pendientes. "mias": asignadas a mi. "equipo": las de todos a quienes
 * alcanza mi rol (solo tiene sentido para alcance EQUIPO o TODO).
 */
export async function listarTareas(ctx: Contexto, de: 'mias' | 'equipo') {
  return enEmpresa(ctx, async (tx) => {
    const asignado =
      de === 'mias' || ctx.rol.alcance === 'PROPIO'
        ? { asignadoId: ctx.membresiaId }
        : ctx.rol.alcance === 'TODO'
          ? {}
          : { asignadoId: (await filtroResponsable(ctx, tx)).propietarioId };

    const hace7dias = new Date(Date.now() - 7 * 86_400_000);
    const filas = await tx.actividad.findMany({
      where: {
        tipo: 'TAREA',
        ...asignado,
        OR: [{ completadaEn: null }, { completadaEn: { gte: hace7dias } }],
      },
      include: { ...INCLUIR, contacto: { select: { id: true, nombres: true, apellidos: true } } },
      orderBy: [{ fecha: { sort: 'asc', nulls: 'last' } }, { creadoEn: 'asc' }],
      take: 500,
    });
    const tareas: VistaTarea[] = filas.map((a) => ({
      ...aVista(ctx, a),
      contacto: { id: a.contacto.id, nombre: `${a.contacto.nombres} ${a.contacto.apellidos}`.trim() },
    }));
    return {
      pendientes: tareas.filter((t) => !t.completadaEn),
      hechas: tareas.filter((t) => t.completadaEn).sort((a, b) => b.completadaEn!.getTime() - a.completadaEn!.getTime()),
    };
  });
}

/** Para la barra lateral y el inicio: mis tareas pendientes y cuantas ya vencieron. */
export async function contarMisTareas(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const base = { tipo: 'TAREA', asignadoId: ctx.membresiaId, completadaEn: null };
    const [pendientes, vencidas] = await Promise.all([
      tx.actividad.count({ where: base }),
      tx.actividad.count({ where: { ...base, fecha: { lt: new Date() } } }),
    ]);
    return { pendientes, vencidas };
  });
}

/** Valor para el input datetime-local de una fecha guardada. */
export function fechaParaInput(ctx: Contexto, fecha: Date | null): string {
  return fecha ? utcALocal(fecha, ctx.empresa.zonaHoraria) : '';
}
