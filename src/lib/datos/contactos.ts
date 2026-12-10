import 'server-only';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, definicionesVisibles, entradaCampos, numero, responsablesAsignables, texto } from './comun.ts';
import { fusionar, leerValores, recortar, type Valores } from '@/nucleo/campos.ts';
import { historial, registrarEvento } from './actividades.ts';
import { conversacionesDeContacto } from './conversaciones.ts';
import { canalesActivos } from './canales.ts';
import { emitir } from './automatizaciones.ts';
import { citasDeContacto } from './agenda.ts';
import { polizasDeContacto } from './polizas.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';
import { whereFiltro, type FiltroContactos } from '@/contactos/filtros.ts';

export interface FilaContacto {
  id: string;
  nombre: string;
  email: string | null;
  telefono: string | null;
  origen: string | null;
  etiquetas: string[];
  responsable: string | null;
  abiertas: number;
  campos: Valores;
}

export const POR_PAGINA = 50;

/** Contactos que ve este usuario, con el filtro de la lista y por páginas. */
export async function listarContactos(ctx: Contexto, filtro: FiltroContactos, pagina = 1) {
  return enEmpresa(ctx, async (tx) => {
    const defs = await definicionesVisibles(ctx, tx, 'CONTACTO');
    const where = { ...(await filtroResponsable(ctx, tx)), ...whereFiltro(filtro, ctx.empresa.zonaHoraria) };
    const [total, filas] = await Promise.all([
      tx.contacto.count({ where }),
      tx.contacto.findMany({
        where,
        include: {
          propietario: { select: { usuario: { select: { nombre: true } } } },
          _count: { select: { oportunidades: { where: { estado: 'ABIERTA' } } } },
        },
        orderBy: [{ actualizadoEn: 'desc' }, { id: 'asc' }],
        skip: (Math.max(1, pagina) - 1) * POR_PAGINA,
        take: POR_PAGINA,
      }),
    ]);
    const contactos: FilaContacto[] = filas.map((c) => ({
      id: c.id,
      nombre: `${c.nombres} ${c.apellidos}`.trim(),
      email: c.email,
      telefono: c.telefono,
      origen: c.origen,
      etiquetas: c.etiquetas,
      responsable: c.propietario?.usuario.nombre ?? null,
      abiertas: c._count.oportunidades,
      campos: recortar(c.campos, defs),
    }));
    return { defs, contactos, total };
  });
}

export async function cargarContacto(ctx: Contexto, id: string) {
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.contacto.findUnique({
      where: { id },
      include: {
        oportunidades: {
          include: { etapa: { select: { nombre: true } }, embudo: { select: { nombre: true } } },
          orderBy: { actualizadoEn: 'desc' },
        },
      },
    });
    if (!c || !(await alcanzaA(ctx, tx, c.propietarioId))) return null;
    const defs = await definicionesVisibles(ctx, tx, 'CONTACTO');
    return {
      defs,
      responsables: await responsablesAsignables(ctx, tx),
      actividades: await historial(ctx, tx, { contactoId: id }),
      conversaciones: await conversacionesDeContacto(tx, id),
      citas: await citasDeContacto(tx, id),
      polizas: await polizasDeContacto(ctx, tx, id),
      canales: await canalesActivos(tx),
      contacto: {
        id: c.id,
        nombres: c.nombres,
        apellidos: c.apellidos,
        email: c.email,
        telefono: c.telefono,
        origen: c.origen,
        etiquetas: c.etiquetas,
        propietarioId: c.propietarioId,
        creadoEn: c.creadoEn,
        bajaCorreoEn: c.bajaCorreoEn,
        bajaWhatsappEn: c.bajaWhatsappEn,
        campos: recortar(c.campos, defs),
      },
      oportunidades: c.oportunidades.map((o) => ({
        id: o.id,
        titulo: o.titulo,
        etapa: o.etapa.nombre,
        embudo: o.embudo.nombre,
        estado: o.estado,
        valor: numero(o.valor),
      })),
    };
  });
}

export async function datosNuevoContacto(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => ({
    defs: await definicionesVisibles(ctx, tx, 'CONTACTO'),
    responsables: await responsablesAsignables(ctx, tx),
  }));
}

export type ResultadoGuardar = { error: string } | { id: string };

export async function guardarContacto(ctx: Contexto, id: string | null, datos: FormData): Promise<ResultadoGuardar> {
  const nombres = texto(datos, 'nombres');
  if (!nombres) return { error: 'Escribe el nombre' };
  const email = texto(datos, 'email').toLowerCase() || null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Correo inválido' };

  const eventos: Evento[] = [];
  const r = await enEmpresa(ctx, async (tx): Promise<ResultadoGuardar> => {
    const defsEditables = await definicionesVisibles(ctx, tx, 'CONTACTO');
    const { valores, errores } = leerValores(defsEditables, entradaCampos(datos));
    if (Object.keys(errores).length) return { error: Object.values(errores).join('. ') };

    const asignables = await responsablesAsignables(ctx, tx);
    const pedido = texto(datos, 'propietarioId');
    const propietarioId = asignables.some((r) => r.id === pedido) ? pedido : ctx.membresiaId;

    const base = {
      nombres,
      apellidos: texto(datos, 'apellidos'),
      email,
      telefono: texto(datos, 'telefono') || null,
      origen: texto(datos, 'origen') || null,
      etiquetas: texto(datos, 'etiquetas').split(',').map((s) => s.trim()).filter(Boolean),
      propietarioId,
    };

    if (!id) {
      const c = await tx.contacto.create({ data: { ...base, empresaId: ctx.empresaId, campos: valores } });
      await registrarEvento(ctx, tx, {
        contactoId: c.id,
        titulo: 'Contacto creado',
        detalle: base.origen ? `Origen: ${base.origen}` : null,
      });
      eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: c.id, origen: base.origen });
      for (const e of base.etiquetas) eventos.push({ tipo: 'ETIQUETA_AGREGADA', contactoId: c.id, etiqueta: e });
      return { id: c.id };
    }

    const actual = await tx.contacto.findUnique({ where: { id } });
    if (!actual || !(await alcanzaA(ctx, tx, actual.propietarioId))) return { error: 'No encontrado' };
    await tx.contacto.update({
      where: { id },
      data: { ...base, campos: fusionar(actual.campos, valores, defsEditables) },
    });
    for (const e of base.etiquetas.filter((x) => !actual.etiquetas.includes(x))) {
      eventos.push({ tipo: 'ETIQUETA_AGREGADA', contactoId: id, etiqueta: e });
    }
    if (actual.propietarioId !== propietarioId) {
      const nuevo = asignables.find((r) => r.id === propietarioId)?.nombre ?? '—';
      await registrarEvento(ctx, tx, { contactoId: id, titulo: `Responsable cambiado a ${nuevo}` });
    }
    return { id };
  });
  await emitir(ctx.empresaId, eventos);
  return r;
}

export async function eliminarContacto(ctx: Contexto, id: string): Promise<boolean> {
  if (!puede(ctx, 'ELIMINAR')) return false;
  return enEmpresa(ctx, async (tx) => {
    const c = await tx.contacto.findUnique({ where: { id } });
    if (!c || !(await alcanzaA(ctx, tx, c.propietarioId))) return false;
    // Las pólizas son registro contable: un cliente con pólizas no se borra.
    if (await tx.poliza.count({ where: { contactoId: id } })) return false;
    await tx.contacto.delete({ where: { id } });
    await auditar(ctx, tx, 'CONTACTO_ELIMINADO', 'Contacto', id, `${c.nombres} ${c.apellidos}`.trim());
    return true;
  });
}
