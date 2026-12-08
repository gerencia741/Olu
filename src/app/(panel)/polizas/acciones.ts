'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/prisma.ts';
import { exigirSesion, filtroPolizas, puedeVerComisiones } from '@/lib/permisos.ts';

/** Nadie toca una póliza que no le corresponde ver. */
async function polizaEnAlcance(polizaId: string) {
  const sesion = await exigirSesion();
  const alcance = await filtroPolizas(sesion);
  const poliza = await prisma.poliza.findFirst({ where: { id: polizaId, ...alcance } });
  if (!poliza) redirect('/polizas');
  return { sesion, poliza };
}

async function anotar(usuarioId: string, accion: string, entidadId: string, detalle?: string) {
  await prisma.auditoria.create({
    data: { usuarioId, accion, entidad: 'Poliza', entidadId, detalle: detalle ?? null },
  });
}

function refrescar(polizaId: string) {
  revalidatePath('/');
  revalidatePath('/polizas');
  revalidatePath('/cartera');
  revalidatePath(`/polizas/${polizaId}`);
}

const Baja = z.object({
  polizaId: z.string().min(1),
  estado: z.enum(['CAIDA', 'ANULADA']),
  fechaBaja: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  motivo: z.string().trim().max(500).optional(),
});

/**
 * Da de baja una póliza. No se borra: se conserva lo devengado hasta la fecha
 * de baja y el historial de quién la vendió. La cartera se recalcula sola.
 */
export async function darDeBaja(datos: FormData): Promise<void> {
  const leido = Baja.safeParse(Object.fromEntries(datos));
  if (!leido.success) return;
  const { polizaId, estado, fechaBaja, motivo } = leido.data;

  const { sesion } = await polizaEnAlcance(polizaId);

  await prisma.poliza.update({
    where: { id: polizaId },
    data: {
      estado,
      fechaBaja: new Date(`${fechaBaja}T00:00:00.000Z`),
      motivoBaja: motivo || null,
    },
  });

  await anotar(sesion.id, estado === 'CAIDA' ? 'POLIZA_CAIDA' : 'POLIZA_ANULADA', polizaId, motivo);
  refrescar(polizaId);
}

export async function reactivar(datos: FormData): Promise<void> {
  const polizaId = String(datos.get('polizaId') ?? '');
  if (!polizaId) return;

  const { sesion } = await polizaEnAlcance(polizaId);

  await prisma.poliza.update({
    where: { id: polizaId },
    data: { estado: 'VIGENTE', fechaBaja: null, motivoBaja: null },
  });

  await anotar(sesion.id, 'POLIZA_REACTIVADA', polizaId);
  refrescar(polizaId);
}

/**
 * Borrado definitivo. Solo gerencia, y pensado para registros cargados por
 * error: para un negocio que se cae lo correcto es darlo de baja.
 */
export async function eliminarPoliza(datos: FormData): Promise<void> {
  const polizaId = String(datos.get('polizaId') ?? '');
  if (!polizaId) return;

  const sesion = await exigirSesion();
  if (sesion.rol !== 'ADMIN') redirect('/polizas');

  const poliza = await prisma.poliza.findUnique({ where: { id: polizaId } });
  if (!poliza) redirect('/polizas');

  await prisma.poliza.delete({ where: { id: polizaId } });
  await anotar(
    sesion.id,
    'POLIZA_ELIMINADA',
    polizaId,
    `Póliza ${poliza.numeroPoliza}, prima ${poliza.prima}, producto ${poliza.productoCodigo}`,
  );

  revalidatePath('/');
  revalidatePath('/polizas');
  revalidatePath('/cartera');
  redirect('/polizas');
}

const Cobro = z.object({
  polizaId: z.string().min(1),
  fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  monto: z.coerce.number().positive(),
  referencia: z.string().trim().max(120).optional(),
});

/** Depósito recibido de Investors. Solo gerencia. */
export async function registrarCobro(datos: FormData): Promise<void> {
  const sesion = await exigirSesion();
  if (!puedeVerComisiones(sesion.rol)) redirect('/');

  const leido = Cobro.safeParse(Object.fromEntries(datos));
  if (!leido.success) return;
  const { polizaId, fecha, monto, referencia } = leido.data;

  await prisma.cobroComision.create({
    data: {
      polizaId,
      fecha: new Date(`${fecha}T00:00:00.000Z`),
      monto,
      referencia: referencia || null,
      registradoPorId: sesion.id,
    },
  });

  await anotar(sesion.id, 'COBRO_REGISTRADO', polizaId, `${monto}`);
  refrescar(polizaId);
}

export async function eliminarCobro(datos: FormData): Promise<void> {
  const sesion = await exigirSesion();
  if (!puedeVerComisiones(sesion.rol)) redirect('/');

  const cobroId = String(datos.get('cobroId') ?? '');
  const cobro = await prisma.cobroComision.findUnique({ where: { id: cobroId } });
  if (!cobro) return;

  await prisma.cobroComision.delete({ where: { id: cobroId } });
  await anotar(sesion.id, 'COBRO_ELIMINADO', cobro.polizaId, `${cobro.monto}`);
  refrescar(cobro.polizaId);
}
