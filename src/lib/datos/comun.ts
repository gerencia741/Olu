import 'server-only';
import type { Tx } from '../db.ts';
import { puede, type Contexto } from '../contexto.ts';
import { equipoDe } from '@/nucleo/equipo.ts';
import { esTipoCampo, visibles, type DefCampo, type Entidad, type Entrada } from '@/nucleo/campos.ts';

export interface DefVista extends DefCampo {
  id: string;
}

/** Todas las definiciones de una entidad, en orden. */
export async function definiciones(tx: Tx, entidad: Entidad): Promise<DefVista[]> {
  const filas = await tx.definicionCampo.findMany({ where: { entidad }, orderBy: [{ orden: 'asc' }, { etiqueta: 'asc' }] });
  return filas.map((f) => ({
    id: f.id,
    clave: f.clave,
    etiqueta: f.etiqueta,
    tipo: esTipoCampo(f.tipo) ? f.tipo : 'TEXTO',
    opciones: f.opciones,
    obligatorio: f.obligatorio,
    sensible: f.sensible,
    ayuda: f.ayuda,
  }));
}

/** Las que este usuario puede ver y editar. */
export async function definicionesVisibles(ctx: Contexto, tx: Tx, entidad: Entidad): Promise<DefVista[]> {
  return visibles(await definiciones(tx, entidad), puede(ctx, 'VER_SENSIBLES')) as DefVista[];
}

/** Lee los campos personalizados de un formulario (inputs llamados "campo.<clave>"). */
export function entradaCampos(datos: FormData): Entrada {
  const salida: Entrada = {};
  for (const llave of new Set(datos.keys())) {
    if (!llave.startsWith('campo.')) continue;
    const todos = datos.getAll(llave).map(String);
    salida[llave.slice(6)] = todos.length > 1 ? todos : todos[0];
  }
  return salida;
}

export function texto(datos: FormData, llave: string): string {
  return String(datos.get(llave) ?? '').trim();
}

export function numero(v: unknown): number {
  return Number(v ?? 0);
}

/** Personas de la empresa a las que este usuario puede asignar registros. */
export async function responsablesAsignables(ctx: Contexto, tx: Tx) {
  const miembros = await tx.membresia.findMany({
    where: { activo: true },
    select: { id: true, supervisorId: true, usuario: { select: { nombre: true } } },
    orderBy: { usuario: { nombre: 'asc' } },
  });
  if (ctx.rol.alcance === 'TODO') return miembros.map((m) => ({ id: m.id, nombre: m.usuario.nombre }));
  if (ctx.rol.alcance === 'PROPIO') {
    return miembros.filter((m) => m.id === ctx.membresiaId).map((m) => ({ id: m.id, nombre: m.usuario.nombre }));
  }
  const ids = equipoDe(miembros, ctx.membresiaId);
  return miembros.filter((m) => ids.has(m.id)).map((m) => ({ id: m.id, nombre: m.usuario.nombre }));
}

export async function auditar(
  ctx: Contexto,
  tx: Tx,
  accion: string,
  entidad: string,
  entidadId: string,
  detalle?: string,
) {
  await tx.auditoria.create({
    data: { empresaId: ctx.empresaId, membresiaId: ctx.membresiaId, accion, entidad, entidadId, detalle },
  });
}
