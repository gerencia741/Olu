'use server';
import { revalidatePath } from 'next/cache';
import { exigirContexto } from '@/lib/contexto.ts';
import * as conf from '@/lib/datos/configuracion.ts';
import { esEntidad } from '@/nucleo/campos.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

function listo(r: Estado): Estado {
  revalidatePath('/', 'layout');
  return r;
}

export async function guardarCampo(entidad: string, id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  if (!esEntidad(entidad)) return { error: 'Entidad inválida' };
  return listo(await conf.guardarCampo(await exigirContexto(), entidad, id, datos));
}

export async function eliminarCampo(id: string): Promise<void> {
  listo(await conf.eliminarCampo(await exigirContexto(), id));
}

export async function moverCampo(id: string, direccion: -1 | 1): Promise<void> {
  await conf.moverCampo(await exigirContexto(), id, direccion);
  listo({});
}

export async function crearEmbudo(_p: Estado, datos: FormData): Promise<Estado> {
  return listo(await conf.crearEmbudo(await exigirContexto(), datos));
}

export async function guardarEtapa(embudoId: string, id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  return listo(await conf.guardarEtapa(await exigirContexto(), embudoId, id, datos));
}

export async function eliminarEtapa(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  return listo(await conf.eliminarEtapa(await exigirContexto(), id));
}

export async function moverEtapa(id: string, direccion: -1 | 1): Promise<void> {
  await conf.moverEtapa(await exigirContexto(), id, direccion);
  listo({});
}

export async function guardarRol(id: string | null, _p: Estado, datos: FormData): Promise<Estado> {
  return listo(await conf.guardarRol(await exigirContexto(), id, datos));
}

export async function invitarUsuario(_p: Estado, datos: FormData): Promise<Estado> {
  return listo(await conf.invitarUsuario(await exigirContexto(), datos));
}

export async function actualizarMiembro(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  return listo(await conf.actualizarMiembro(await exigirContexto(), id, datos));
}

export async function guardarModulos(_p: Estado, datos: FormData): Promise<Estado> {
  return listo(await conf.guardarModulos(await exigirContexto(), datos));
}
