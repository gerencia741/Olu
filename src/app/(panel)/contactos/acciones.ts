'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { eliminarContacto, guardarContacto } from '@/lib/datos/contactos.ts';
import { accionEnLote, eliminarLista, fusionarContactos, guardarLista } from '@/lib/datos/listas.ts';
import { deshacerImportacion, importarContactos, revisarImportacion, type PedidoImportacion, type Resumen } from '@/lib/datos/importar.ts';
import { filtroAParams, leerFiltro } from '@/contactos/filtros.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

export async function guardar(id: string | null, _previo: Estado, datos: FormData): Promise<Estado> {
  const ctx = await exigirContexto();
  const r = await guardarContacto(ctx, id, datos);
  if ('error' in r) return { error: r.error };
  revalidatePath('/contactos');
  if (!id) redirect(`/contactos/${r.id}`);
  return { ok: 'Contacto guardado' };
}

export async function eliminar(id: string): Promise<void> {
  const ctx = await exigirContexto();
  if (!(await eliminarContacto(ctx, id))) redirect(`/contactos/`);
  revalidatePath('/contactos');
  redirect('/contactos');
}

function filtroDe(datos: FormData) {
  try {
    return leerFiltro(JSON.parse(String(datos.get('filtro') ?? '{}')));
  } catch {
    return leerFiltro({});
  }
}

export async function guardarListaAccion(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  const filtro = filtroDe(datos);
  const r = await guardarLista(await exigirContexto(), id, {
    nombre: String(datos.get('nombre') ?? ''),
    compartida: datos.get('compartida') === 'si',
    filtro,
  });
  revalidatePath('/contactos');
  if (r.id && !r.error) redirect(`/contactos?lista=${r.id}&${filtroAParams(filtro)}`);
  return r;
}

export async function eliminarListaAccion(id: string): Promise<void> {
  await eliminarLista(await exigirContexto(), id);
  revalidatePath('/contactos');
  redirect('/contactos');
}

export async function lote(_p: Estado, datos: FormData): Promise<Estado> {
  const r = await accionEnLote(await exigirContexto(), {
    accion: String(datos.get('accion') ?? ''),
    ids: datos.getAll('ids').map(String),
    todos: datos.get('todos') === 'si',
    filtro: filtroDe(datos),
    etiqueta: String(datos.get('etiqueta') ?? ''),
    responsableId: String(datos.get('responsableId') ?? ''),
  });
  revalidatePath('/contactos');
  return r;
}

export async function fusionar(_p: Estado, datos: FormData): Promise<Estado> {
  const principal = String(datos.get('principal') ?? '');
  const r = await fusionarContactos(await exigirContexto(), principal, datos.getAll('ids').map(String));
  revalidatePath('/contactos', 'layout');
  return r;
}

export async function revisarArchivo(p: PedidoImportacion): Promise<Resumen> {
  return revisarImportacion(await exigirContexto(), p);
}

export async function importarArchivo(p: PedidoImportacion): Promise<Resumen> {
  const r = await importarContactos(await exigirContexto(), p);
  revalidatePath('/contactos', 'layout');
  return r;
}

export async function deshacer(id: string): Promise<void> {
  await deshacerImportacion(await exigirContexto(), id);
  revalidatePath('/contactos', 'layout');
}
