import 'server-only';
import type { Tx } from '../db.ts';
import { alcanzaA, enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, definicionesVisibles, responsablesAsignables } from './comun.ts';
import { registrarEvento } from './actividades.ts';
import { leerFiltro, whereFiltro, type FiltroContactos } from '@/contactos/filtros.ts';
import { escribirCsv } from '@/nucleo/csv.ts';
import { recortar, type ValorCampo } from '@/nucleo/campos.ts';
import { soloDigitos } from '@/canales/comun.ts';
import type { Estado } from '@/componentes/Formulario.tsx';
import type { Evento } from '@/automatizaciones/reglas.ts';
import { emitir } from './automatizaciones.ts';

// Listas inteligentes, acciones en lote, exportación y duplicados.
// Todo pasa por el alcance del rol: nadie ve, cambia ni exporta contactos
// que no le tocan.

/** Contactos que ve este usuario y cumplen el filtro. */
async function whereContactos(ctx: Contexto, tx: Tx, f: FiltroContactos) {
  return { ...(await filtroResponsable(ctx, tx)), ...whereFiltro(f, ctx.empresa.zonaHoraria) };
}

// --- Opciones de los filtros -------------------------------------------------------

export async function opcionesFiltro(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const [etiquetas, origenes, responsables, listas] = await Promise.all([
      tx.$queryRaw<{ e: string }[]>`SELECT DISTINCT unnest("etiquetas") AS e FROM "Contacto" ORDER BY 1 LIMIT 300`,
      tx.contacto.findMany({ where: { origen: { not: null } }, distinct: ['origen'], select: { origen: true }, orderBy: { origen: 'asc' }, take: 100 }),
      responsablesAsignables(ctx, tx),
      misListas(ctx, tx),
    ]);
    return {
      etiquetas: etiquetas.map((x) => x.e),
      origenes: origenes.map((o) => o.origen!).filter(Boolean),
      responsables,
      listas,
    };
  });
}

// --- Listas guardadas -----------------------------------------------------------------

async function misListas(ctx: Contexto, tx: Tx) {
  const filas = await tx.listaContactos.findMany({
    where: { OR: [{ compartida: true }, { autorId: ctx.membresiaId }] },
    select: { id: true, nombre: true, filtro: true, compartida: true, autorId: true },
    orderBy: { nombre: 'asc' },
  });
  return filas.map((l) => ({ ...l, filtro: leerFiltro(l.filtro), mia: l.autorId === ctx.membresiaId }));
}

export async function listasVisibles(ctx: Contexto) {
  return enEmpresa(ctx, (tx) => misListas(ctx, tx));
}

export async function cargarLista(ctx: Contexto, id: string) {
  return (await listasVisibles(ctx)).find((l) => l.id === id) ?? null;
}

/** Quién puede cambiar una lista: quien la creó, o quien configura la empresa. */
function puedeEditar(ctx: Contexto, autorId: string | null) {
  return autorId === ctx.membresiaId || puede(ctx, 'CONFIGURAR');
}

export async function guardarLista(
  ctx: Contexto,
  id: string | null,
  d: { nombre: string; compartida: boolean; filtro: FiltroContactos },
): Promise<Estado & { id?: string }> {
  const nombre = d.nombre.trim().slice(0, 80);
  if (!nombre) return { error: 'Ponle un nombre a la lista.' };
  return enEmpresa(ctx, async (tx) => {
    if (id) {
      const l = await tx.listaContactos.findUnique({ where: { id }, select: { autorId: true } });
      if (!l || !puedeEditar(ctx, l.autorId)) return { error: 'No puedes cambiar esta lista.' };
      await tx.listaContactos.update({ where: { id }, data: { nombre, compartida: d.compartida, filtro: d.filtro as object } });
      return { ok: 'Lista actualizada.', id };
    }
    const nueva = await tx.listaContactos.create({
      data: { empresaId: ctx.empresaId, nombre, compartida: d.compartida, filtro: d.filtro as object, autorId: ctx.membresiaId },
      select: { id: true },
    });
    return { ok: 'Lista guardada.', id: nueva.id };
  });
}

export async function eliminarLista(ctx: Contexto, id: string): Promise<boolean> {
  return enEmpresa(ctx, async (tx) => {
    const l = await tx.listaContactos.findUnique({ where: { id }, select: { autorId: true } });
    if (!l || !puedeEditar(ctx, l.autorId)) return false;
    await tx.listaContactos.delete({ where: { id } });
    return true;
  });
}

// --- Acciones en lote -------------------------------------------------------------------

export const ACCIONES_LOTE = {
  ETIQUETAR: 'Agregar etiqueta',
  QUITAR_ETIQUETA: 'Quitar etiqueta',
  ASIGNAR: 'Cambiar responsable',
  ELIMINAR: 'Eliminar',
} as const;
export type AccionLote = keyof typeof ACCIONES_LOTE;

const TOPE_LOTE = 5000;

/**
 * Aplica una acción a los contactos elegidos (ids) o a todos los que cumplen
 * el filtro. Los ids se cruzan con el alcance: un id ajeno simplemente no cuenta.
 */
export async function accionEnLote(
  ctx: Contexto,
  d: { accion: string; ids: string[]; todos: boolean; filtro: FiltroContactos; etiqueta: string; responsableId: string },
): Promise<Estado> {
  const accion = d.accion as AccionLote;
  if (!(accion in ACCIONES_LOTE)) return { error: 'Elige qué hacer.' };
  if (!d.todos && !d.ids.length) return { error: 'Marca al menos un contacto.' };
  if (accion === 'ELIMINAR' && !puede(ctx, 'ELIMINAR')) return { error: 'No tienes permiso para eliminar contactos.' };
  const etiqueta = d.etiqueta.trim().slice(0, 60);
  if ((accion === 'ETIQUETAR' || accion === 'QUITAR_ETIQUETA') && !etiqueta) return { error: 'Escribe la etiqueta.' };

  const eventos: Evento[] = [];
  const r = await enEmpresa(ctx, async (tx): Promise<Estado> => {
    const base = await whereContactos(ctx, tx, d.filtro);
    const where = d.todos ? base : { ...(await filtroResponsable(ctx, tx)), id: { in: d.ids.slice(0, TOPE_LOTE) } };
    const elegidos = await tx.contacto.findMany({ where, select: { id: true, etiquetas: true }, take: TOPE_LOTE + 1 });
    if (elegidos.length > TOPE_LOTE) return { error: `Son más de ${TOPE_LOTE} contactos: achica el filtro y hazlo por partes.` };
    if (!elegidos.length) return { error: 'Ningún contacto cumple.' };
    const ids = elegidos.map((c) => c.id);

    if (accion === 'ETIQUETAR') {
      const sinElla = elegidos.filter((c) => !c.etiquetas.includes(etiqueta)).map((c) => c.id);
      await tx.$executeRaw`UPDATE "Contacto" SET "etiquetas" = array_append("etiquetas", ${etiqueta}), "actualizadoEn" = now() WHERE id = ANY(${sinElla})`;
      await auditar(ctx, tx, 'LOTE_ETIQUETAR', 'Contacto', '*', `${etiqueta} · ${sinElla.length}`);
      // Las automatizaciones de "se le pone una etiqueta" corren también en lote.
      for (const id of sinElla) eventos.push({ tipo: 'ETIQUETA_AGREGADA', contactoId: id, etiqueta });
      return { ok: `Etiqueta «${etiqueta}» agregada a ${sinElla.length} contacto${sinElla.length === 1 ? '' : 's'}.` };
    }
    if (accion === 'QUITAR_ETIQUETA') {
      const conElla = elegidos.filter((c) => c.etiquetas.includes(etiqueta)).map((c) => c.id);
      await tx.$executeRaw`UPDATE "Contacto" SET "etiquetas" = array_remove("etiquetas", ${etiqueta}), "actualizadoEn" = now() WHERE id = ANY(${conElla})`;
      await auditar(ctx, tx, 'LOTE_QUITAR_ETIQUETA', 'Contacto', '*', `${etiqueta} · ${conElla.length}`);
      return { ok: `Etiqueta «${etiqueta}» quitada de ${conElla.length} contacto${conElla.length === 1 ? '' : 's'}.` };
    }
    if (accion === 'ASIGNAR') {
      const asignables = await responsablesAsignables(ctx, tx);
      const quien = d.responsableId === 'NINGUNO' ? null : asignables.find((r) => r.id === d.responsableId);
      if (quien === undefined) return { error: 'Elige un responsable a tu alcance.' };
      if (!quien && ctx.rol.alcance !== 'TODO') return { error: 'Solo quien ve toda la empresa puede dejar contactos sin responsable.' };
      await tx.contacto.updateMany({ where: { id: { in: ids } }, data: { propietarioId: quien?.id ?? null } });
      await auditar(ctx, tx, 'LOTE_ASIGNAR', 'Contacto', '*', `${quien?.nombre ?? 'sin responsable'} · ${ids.length}`);
      return { ok: `${ids.length} contacto${ids.length === 1 ? '' : 's'} ahora a cargo de ${quien?.nombre ?? 'nadie'}.` };
    }
    // ELIMINAR: los clientes con pólizas no se borran (son registro contable).
    const conPolizas = new Set(
      (await tx.poliza.findMany({ where: { contactoId: { in: ids } }, select: { contactoId: true } })).map((p) => p.contactoId),
    );
    const borrables = ids.filter((id) => !conPolizas.has(id));
    await tx.contacto.deleteMany({ where: { id: { in: borrables } } });
    await auditar(ctx, tx, 'LOTE_ELIMINAR', 'Contacto', '*', `${borrables.length}`);
    return {
      ok:
        `${borrables.length} contacto${borrables.length === 1 ? '' : 's'} eliminado${borrables.length === 1 ? '' : 's'}.` +
        (conPolizas.size ? ` ${conPolizas.size} con pólizas no se borraron.` : ''),
    };
  });
  for (let i = 0; i < eventos.length; i += 200) await emitir(ctx.empresaId, eventos.slice(i, i + 200));
  return r;
}

// --- Exportar -----------------------------------------------------------------------------

function valorExportable(v: ValorCampo | undefined): string {
  if (v === undefined) return '';
  if (Array.isArray(v)) return v.join('; ');
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  return String(v);
}

/**
 * CSV con los contactos del filtro que este usuario ve. Los campos sensibles
 * solo salen si su rol puede verlos. Queda en la auditoría.
 */
export async function exportarContactos(ctx: Contexto, f: FiltroContactos, separador: ',' | ';'): Promise<{ csv: string; total: number } | null> {
  if (!puede(ctx, 'EXPORTAR')) return null;
  return enEmpresa(ctx, async (tx) => {
    const defs = await definicionesVisibles(ctx, tx, 'CONTACTO');
    const filas = await tx.contacto.findMany({
      where: await whereContactos(ctx, tx, f),
      include: { propietario: { select: { usuario: { select: { nombre: true } } } } },
      orderBy: { creadoEn: 'asc' },
      take: 50_000,
    });
    const encabezado = [
      'Nombres', 'Apellidos', 'Correo', 'Teléfono', 'Origen', 'Etiquetas', 'Responsable', 'Creado',
      ...defs.map((d) => d.etiqueta),
      'No recibe correos', 'No recibe WhatsApp',
    ];
    const cuerpo = filas.map((c) => {
      const campos = recortar(c.campos, defs);
      return [
        c.nombres, c.apellidos, c.email ?? '', c.telefono ?? '', c.origen ?? '', c.etiquetas.join(', '),
        c.propietario?.usuario.nombre ?? '', c.creadoEn.toISOString().slice(0, 10),
        ...defs.map((d) => valorExportable(campos[d.clave])),
        c.bajaCorreoEn ? 'Sí' : '', c.bajaWhatsappEn ? 'Sí' : '',
      ];
    });
    await auditar(ctx, tx, 'EXPORTAR', 'Contacto', '*', `${filas.length} contactos`);
    return { csv: escribirCsv([encabezado, ...cuerpo], separador), total: filas.length };
  });
}

// --- Duplicados -----------------------------------------------------------------------------

export interface GrupoDuplicado {
  motivo: string;
  contactos: {
    id: string;
    nombre: string;
    email: string | null;
    telefono: string | null;
    responsable: string | null;
    origen: string | null;
    creadoEn: Date;
    oportunidades: number;
    conversaciones: number;
  }[];
}

/** Contactos con el mismo correo o el mismo teléfono (últimos 9 dígitos), dentro del alcance. */
export async function buscarDuplicados(ctx: Contexto): Promise<GrupoDuplicado[]> {
  return enEmpresa(ctx, async (tx) => {
    const visibles = await tx.contacto.findMany({
      where: await filtroResponsable(ctx, tx),
      select: { id: true, email: true, telefono: true },
    });
    const grupos = new Map<string, string[]>();
    for (const c of visibles) {
      const claves = [
        c.email ? `Mismo correo: ${c.email.trim().toLowerCase()}` : null,
        c.telefono && soloDigitos(c.telefono).length >= 9 ? `Mismo teléfono: …${soloDigitos(c.telefono).slice(-9)}` : null,
      ];
      for (const k of claves) if (k) grupos.set(k, [...(grupos.get(k) ?? []), c.id]);
    }
    const repetidos = [...grupos.entries()].filter(([, ids]) => ids.length > 1).slice(0, 100);
    // Un mismo par puede repetir por correo y por teléfono: se muestra una vez.
    const vistos = new Set<string>();
    const unicos = repetidos.filter(([, ids]) => {
      const k = [...ids].sort().join(',');
      if (vistos.has(k)) return false;
      vistos.add(k);
      return true;
    });
    const ids = [...new Set(unicos.flatMap(([, x]) => x))];
    const datos = await tx.contacto.findMany({
      where: { id: { in: ids } },
      include: {
        propietario: { select: { usuario: { select: { nombre: true } } } },
        _count: { select: { oportunidades: true, conversaciones: true } },
      },
    });
    const porId = new Map(datos.map((c) => [c.id, c]));
    return unicos.map(([motivo, x]) => ({
      motivo,
      contactos: x
        .map((id) => porId.get(id)!)
        .filter(Boolean)
        .sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime())
        .map((c) => ({
          id: c.id,
          nombre: `${c.nombres} ${c.apellidos}`.trim(),
          email: c.email,
          telefono: c.telefono,
          responsable: c.propietario?.usuario.nombre ?? null,
          origen: c.origen,
          creadoEn: c.creadoEn,
          oportunidades: c._count.oportunidades,
          conversaciones: c._count.conversaciones,
        })),
    }));
  });
}

/**
 * Junta varios contactos en uno: pasa al principal sus oportunidades,
 * historial, conversaciones, citas, formularios, pólizas y campañas;
 * completa los datos que le falten; une las etiquetas; y respeta cualquier
 * baja de campañas. Después borra los demás.
 */
export async function fusionarContactos(ctx: Contexto, principalId: string, otrosIds: string[]): Promise<Estado> {
  if (!puede(ctx, 'ELIMINAR')) return { error: 'Fusionar borra contactos: necesitas el permiso de eliminar.' };
  const otros = [...new Set(otrosIds)].filter((id) => id !== principalId).slice(0, 20);
  if (!otros.length) return { error: 'Elige al menos un contacto para juntar con el principal.' };

  return enEmpresa(ctx, async (tx) => {
    const todos = await tx.contacto.findMany({ where: { id: { in: [principalId, ...otros] } } });
    const p = todos.find((c) => c.id === principalId);
    const resto = todos.filter((c) => c.id !== principalId);
    if (!p || resto.length !== otros.length) return { error: 'Alguno de los contactos ya no existe.' };
    for (const c of todos) if (!(await alcanzaA(ctx, tx, c.propietarioId))) return { error: 'Alguno de los contactos no está a tu alcance.' };

    // Lo más antiguo primero: si falta un dato, gana el que lo tuvo antes.
    resto.sort((a, b) => a.creadoEn.getTime() - b.creadoEn.getTime());
    const primero = <T>(v: T | null, f: (c: (typeof resto)[number]) => T | null) => v || resto.map(f).find(Boolean) || v;
    const camposP = (p.campos && typeof p.campos === 'object' ? p.campos : {}) as Record<string, unknown>;
    const campos = { ...Object.assign({}, ...resto.map((c) => (c.campos && typeof c.campos === 'object' ? c.campos : {}))), ...camposP };
    const fechaMin = (...f: (Date | null)[]) => f.filter((x): x is Date => !!x).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;

    const ids = resto.map((c) => c.id);
    const mover = { where: { contactoId: { in: ids } }, data: { contactoId: p.id } };
    await tx.oportunidad.updateMany(mover);
    await tx.actividad.updateMany(mover);
    await tx.conversacion.updateMany(mover);
    // Las citas cambian de nombre de contacto: se vuelven a copiar al calendario externo.
    await tx.cita.updateMany({ ...mover, data: { ...mover.data, porSincronizar: true } });
    await tx.envioFormulario.updateMany(mover);
    await tx.poliza.updateMany(mover);
    await tx.documentoCobro.updateMany(mover);
    await tx.cobroRecurrente.updateMany(mover);
    await tx.contrato.updateMany(mover);
    await tx.solicitudResena.updateMany(mover);
    await tx.respuestaEncuesta.updateMany(mover);
    await tx.ejecucionAutomatizacion.updateMany(mover);
    // Campañas: si el principal ya estaba en la misma, se queda el suyo.
    const yaEn = (await tx.destinatarioCampana.findMany({ where: { contactoId: p.id }, select: { campanaId: true } })).map((d) => d.campanaId);
    await tx.destinatarioCampana.deleteMany({ where: { contactoId: { in: ids }, campanaId: { in: yaEn } } });
    await tx.destinatarioCampana.updateMany(mover);

    await tx.contacto.update({
      where: { id: p.id },
      data: {
        apellidos: primero(p.apellidos, (c) => c.apellidos) ?? '',
        email: primero(p.email, (c) => c.email),
        telefono: primero(p.telefono, (c) => c.telefono),
        origen: primero(p.origen, (c) => c.origen),
        companiaId: primero(p.companiaId, (c) => c.companiaId),
        propietarioId: primero(p.propietarioId, (c) => c.propietarioId),
        etiquetas: [...new Set([...p.etiquetas, ...resto.flatMap((c) => c.etiquetas)])],
        campos: campos as object,
        bajaCorreoEn: fechaMin(p.bajaCorreoEn, ...resto.map((c) => c.bajaCorreoEn)),
        bajaWhatsappEn: fechaMin(p.bajaWhatsappEn, ...resto.map((c) => c.bajaWhatsappEn)),
      },
    });
    await tx.contacto.deleteMany({ where: { id: { in: ids } } });
    const nombres = resto.map((c) => `${c.nombres} ${c.apellidos}`.trim()).join(', ');
    await registrarEvento(ctx, tx, { contactoId: p.id, titulo: 'Contactos fusionados', detalle: `Se juntó con: ${nombres}` });
    await auditar(ctx, tx, 'FUSIONAR', 'Contacto', p.id, nombres);
    return { ok: `Listo: ${resto.length + 1} contactos quedaron en uno.` };
  });
}
