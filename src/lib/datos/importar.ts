import 'server-only';
import type { Tx } from '../db.ts';
import { enEmpresa, filtroResponsable, puede, type Contexto } from '../contexto.ts';
import { auditar, definicionesVisibles, responsablesAsignables } from './comun.ts';
import { emitir } from './automatizaciones.ts';
import { leerCsv } from '@/nucleo/csv.ts';
import { soloDigitos } from '@/canales/comun.ts';
import {
  MAX_FILAS,
  prepararFilas,
  type Destino,
  type FilaImportable,
  type OpcionesImportacion,
} from '@/contactos/importar.ts';
import type { Evento } from '@/automatizaciones/reglas.ts';

// Importar contactos: el navegador lee el archivo y propone las columnas; aquí
// se vuelve a leer y validar todo (no se confía en lo que manda el navegador),
// se buscan los que ya existen y se guarda en partes.

export interface PedidoImportacion {
  archivo: string;
  texto: string;
  separador: string;
  destinos: Destino[];
  opciones: OpcionesImportacion;
}

export interface Resumen {
  error?: string;
  nuevos: number;
  actualizar: number;
  omitidos: number;
  errores: { fila: number; motivo: string }[];
  importacionId?: string;
}

const VACIO: Resumen = { nuevos: 0, actualizar: 0, omitidos: 0, errores: [] };

function separadorValido(s: string): ',' | ';' | '\t' {
  return s === ';' || s === '\t' ? s : ',';
}

/** Lo que existe en la empresa, para encontrar duplicados por correo o teléfono. */
async function indiceExistentes(tx: Tx) {
  const todos = await tx.contacto.findMany({ select: { id: true, email: true, telefono: true, propietarioId: true } });
  const porCorreo = new Map<string, (typeof todos)[number]>();
  const porTelefono = new Map<string, (typeof todos)[number]>();
  for (const c of todos) {
    if (c.email) porCorreo.set(c.email.trim().toLowerCase(), c);
    const d = soloDigitos(c.telefono ?? '');
    if (d.length >= 9) porTelefono.set(d.slice(-9), c);
    else if (d) porTelefono.set(d, c);
  }
  return (f: FilaImportable) => {
    if (f.email && porCorreo.has(f.email)) return porCorreo.get(f.email)!;
    const d = soloDigitos(f.telefono ?? '');
    return d ? (porTelefono.get(d.length >= 9 ? d.slice(-9) : d) ?? null) : null;
  };
}

async function preparar(ctx: Contexto, tx: Tx, p: PedidoImportacion) {
  const filas = leerCsv(p.texto, separadorValido(p.separador));
  if (filas.length < 2) return { error: 'El archivo no tiene filas debajo del encabezado.' } as const;
  if (filas.length - 1 > MAX_FILAS) return { error: `El archivo tiene ${filas.length - 1} filas: el máximo es ${MAX_FILAS} por importación.` } as const;
  const destinos = filas[0].map((_, i) => p.destinos[i] ?? '');
  if (!destinos.some((d) => d === 'nombres' || d === 'nombre_completo' || d === 'email' || d === 'telefono')) {
    return { error: 'Indica al menos qué columna es el nombre, el correo o el teléfono.' } as const;
  }

  const defs = await definicionesVisibles(ctx, tx, 'CONTACTO');
  const asignables = await responsablesAsignables(ctx, tx);
  const correos = await tx.membresia.findMany({
    where: { id: { in: asignables.map((a) => a.id) } },
    select: { id: true, usuario: { select: { email: true } } },
  });
  const responsables = asignables.map((a) => ({ ...a, email: correos.find((c) => c.id === a.id)?.usuario.email ?? '' }));
  const opciones = {
    ...p.opciones,
    // Solo se asigna a alguien a tu alcance; si no, a ti.
    responsableId: asignables.some((a) => a.id === p.opciones.responsableId) ? p.opciones.responsableId : ctx.membresiaId,
  };
  const prep = prepararFilas(filas.slice(1), destinos, defs, responsables, opciones);
  const existente = await indiceExistentes(tx);
  const alcance = await filtroResponsable(ctx, tx);
  const mios = (propietarioId: string | null) => {
    const a = alcance.propietarioId;
    if (a === undefined) return true;
    if (typeof a === 'string') return propietarioId === a;
    return !!propietarioId && a.in.includes(propietarioId);
  };

  const nuevos: FilaImportable[] = [];
  const actualizar: { fila: FilaImportable; id: string }[] = [];
  const errores = [...prep.errores];
  let omitidos = 0;
  for (const f of prep.filas) {
    const ya = existente(f);
    if (!ya) nuevos.push(f);
    else if (!mios(ya.propietarioId)) errores.push({ fila: f.fila, motivo: 'Ya existe, a cargo de otra persona' });
    else if (opciones.duplicados === 'SALTAR') omitidos++;
    else actualizar.push({ fila: f, id: ya.id });
  }
  errores.sort((a, b) => a.fila - b.fila);
  return { nuevos, actualizar, omitidos, errores, opciones, defs } as const;
}

/** Cuenta qué pasaría, sin guardar nada. */
export async function revisarImportacion(ctx: Contexto, p: PedidoImportacion): Promise<Resumen> {
  if (!puede(ctx, 'IMPORTAR')) return { ...VACIO, error: 'No tienes permiso para importar contactos.' };
  return enEmpresa(ctx, async (tx) => {
    const r = await preparar(ctx, tx, p);
    if ('error' in r) return { ...VACIO, error: r.error };
    return { nuevos: r.nuevos.length, actualizar: r.actualizar.length, omitidos: r.omitidos, errores: r.errores.slice(0, 200) };
  });
}

const PARTE = 250;

/** Guarda los contactos. Crea los nuevos y, si se eligió, completa los existentes. */
export async function importarContactos(ctx: Contexto, p: PedidoImportacion): Promise<Resumen> {
  if (!puede(ctx, 'IMPORTAR')) return { ...VACIO, error: 'No tienes permiso para importar contactos.' };

  const r = await enEmpresa(ctx, async (tx) => {
    const prep = await preparar(ctx, tx, p);
    if ('error' in prep && prep.error) return { error: prep.error };
    if (!('nuevos' in prep)) return { error: 'No se pudo leer el archivo.' };
    const imp = await tx.importacion.create({
      data: {
        empresaId: ctx.empresaId,
        archivo: p.archivo.slice(0, 200) || 'archivo.csv',
        omitidos: prep.omitidos + prep.errores.length,
        errores: prep.errores.slice(0, 200) as object,
        autorId: ctx.membresiaId,
      },
      select: { id: true },
    });
    await auditar(ctx, tx, 'IMPORTAR', 'Importacion', imp.id, p.archivo.slice(0, 200));
    return { ...prep, importacionId: imp.id };
  });
  if (!('importacionId' in r)) return { ...VACIO, error: r.error };

  // Por partes: una transacción enorme bloquearía la base y podría vencer.
  const eventos: Evento[] = [];
  let creados = 0;
  for (let i = 0; i < r.nuevos.length; i += PARTE) {
    const parte = r.nuevos.slice(i, i + PARTE);
    const hechos = await enEmpresa(ctx, (tx) =>
      tx.contacto.createManyAndReturn({
        data: parte.map((f) => ({
          empresaId: ctx.empresaId,
          nombres: f.nombres,
          apellidos: f.apellidos,
          email: f.email,
          telefono: f.telefono,
          origen: f.origen,
          etiquetas: f.etiquetas,
          propietarioId: f.responsableId,
          campos: f.campos,
          importacionId: r.importacionId,
        })),
        select: { id: true, origen: true, etiquetas: true },
      }),
    );
    creados += hechos.length;
    if (r.opciones.automatizaciones) {
      for (const c of hechos) {
        eventos.push({ tipo: 'CONTACTO_CREADO', contactoId: c.id, origen: c.origen });
        for (const e of c.etiquetas) eventos.push({ tipo: 'ETIQUETA_AGREGADA', contactoId: c.id, etiqueta: e });
      }
    }
  }

  let actualizados = 0;
  for (let i = 0; i < r.actualizar.length; i += PARTE) {
    const parte = r.actualizar.slice(i, i + PARTE);
    actualizados += await enEmpresa(ctx, async (tx) => {
      const actuales = await tx.contacto.findMany({ where: { id: { in: parte.map((x) => x.id) } } });
      for (const { fila: f, id } of parte) {
        const a = actuales.find((c) => c.id === id);
        if (!a) continue;
        // Completar: lo que ya tiene el contacto no se pisa; el archivo solo llena
        // lo vacío. Las etiquetas se suman.
        await tx.contacto.update({
          where: { id },
          data: {
            apellidos: a.apellidos || f.apellidos,
            email: a.email || f.email,
            telefono: a.telefono || f.telefono,
            origen: a.origen || f.origen,
            propietarioId: a.propietarioId ?? f.responsableId,
            etiquetas: [...new Set([...a.etiquetas, ...f.etiquetas])],
            campos: { ...f.campos, ...((a.campos && typeof a.campos === 'object' ? a.campos : {}) as object) },
          },
        });
      }
      return parte.length;
    });
  }

  await enEmpresa(ctx, (tx) =>
    tx.importacion.update({ where: { id: r.importacionId }, data: { creados, actualizados } }),
  );
  for (let i = 0; i < eventos.length; i += 200) await emitir(ctx.empresaId, eventos.slice(i, i + 200));
  return { nuevos: creados, actualizar: actualizados, omitidos: r.omitidos, errores: r.errores.slice(0, 200), importacionId: r.importacionId };
}

// --- Historial y deshacer --------------------------------------------------------------

export async function listarImportaciones(ctx: Contexto) {
  if (!puede(ctx, 'IMPORTAR')) return [];
  return enEmpresa(ctx, async (tx) => {
    const filas = await tx.importacion.findMany({
      orderBy: { creadoEn: 'desc' },
      take: 30,
      include: { autor: { select: { usuario: { select: { nombre: true } } } }, _count: { select: { contactos: true } } },
    });
    return filas.map((f) => ({
      id: f.id,
      archivo: f.archivo,
      creados: f.creados,
      actualizados: f.actualizados,
      omitidos: f.omitidos,
      errores: (Array.isArray(f.errores) ? f.errores : []) as { fila: number; motivo: string }[],
      quedan: f._count.contactos,
      deshechaEn: f.deshechaEn,
      creadoEn: f.creadoEn,
      autor: f.autor?.usuario.nombre ?? null,
    }));
  });
}

/**
 * Borra los contactos que creó la importación. Los que ya tienen pólizas se
 * quedan; los que se actualizaron no se tocan (no hay cómo saber qué tenían).
 */
export async function deshacerImportacion(ctx: Contexto, id: string): Promise<{ ok?: string; error?: string }> {
  if (!puede(ctx, 'IMPORTAR') || !puede(ctx, 'ELIMINAR')) return { error: 'Necesitas los permisos de importar y de eliminar.' };
  return enEmpresa(ctx, async (tx) => {
    const imp = await tx.importacion.findUnique({ where: { id }, select: { deshechaEn: true } });
    if (!imp || imp.deshechaEn) return { error: 'Esta importación ya se deshizo.' };
    const conPolizas = await tx.poliza.findMany({ where: { contacto: { importacionId: id } }, select: { contactoId: true } });
    const r = await tx.contacto.deleteMany({
      where: { importacionId: id, ...(await filtroResponsable(ctx, tx)), id: { notIn: conPolizas.map((p) => p.contactoId) } },
    });
    await tx.importacion.update({ where: { id }, data: { deshechaEn: new Date() } });
    await auditar(ctx, tx, 'DESHACER_IMPORTACION', 'Importacion', id, `${r.count} contactos borrados`);
    return { ok: `Se borraron ${r.count} contactos de esa importación.` };
  });
}
