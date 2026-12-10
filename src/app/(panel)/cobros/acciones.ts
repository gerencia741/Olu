'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import {
  anularCobro,
  cambiarOportunidad,
  cobrarCotizacion,
  duplicarDocumento,
  eliminarBorrador,
  emitirDocumento,
  enviarDocumento,
  guardarDocumento,
  quitarPago,
  registrarPagoManual,
  responderCotizacionInterna,
} from '@/lib/datos/cobros.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

const refrescar = () => revalidatePath('/cobros', 'layout');

export async function guardar(id: string | null, tipo: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await guardarDocumento(await exigirContexto(), id, tipo, datos);
  refrescar();
  if (r.id && !r.error) redirect(`/cobros/${r.id}`);
  return r;
}

export async function emitir(id: string, _p: Estado, _d: FormData): Promise<Estado> {
  const r = await emitirDocumento(await exigirContexto(), id);
  refrescar();
  return r;
}

export async function enviar(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await enviarDocumento(await exigirContexto(), id, datos);
  refrescar();
  return r;
}

export async function registrarPago(id: string, _p: Estado, datos: FormData): Promise<Estado> {
  const r = await registrarPagoManual(await exigirContexto(), id, datos);
  refrescar();
  return r;
}

export async function quitar(id: string, pagoId: string): Promise<Estado> {
  const r = await quitarPago(await exigirContexto(), id, pagoId);
  refrescar();
  return r;
}

export async function responder(id: string, acepta: boolean): Promise<void> {
  await responderCotizacionInterna(await exigirContexto(), id, acepta);
  refrescar();
}

export async function oportunidad(id: string, datos: FormData): Promise<void> {
  await cambiarOportunidad(await exigirContexto(), id, String(datos.get('oportunidadId') ?? ''));
  refrescar();
}

export async function cobrar(id: string): Promise<void> {
  const nuevo = await cobrarCotizacion(await exigirContexto(), id);
  refrescar();
  if (nuevo) redirect(`/cobros/${nuevo}`);
}

export async function duplicar(id: string): Promise<void> {
  const nuevo = await duplicarDocumento(await exigirContexto(), id);
  refrescar();
  if (nuevo) redirect(`/cobros/${nuevo}/editar`);
}

export async function anular(id: string): Promise<Estado> {
  const r = await anularCobro(await exigirContexto(), id);
  refrescar();
  return r;
}

export async function eliminar(id: string): Promise<Estado> {
  const ok = await eliminarBorrador(await exigirContexto(), id);
  if (!ok) return { error: 'Solo se borra un borrador.' };
  refrescar();
  redirect('/cobros');
}
