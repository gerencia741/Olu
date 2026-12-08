'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { prisma } from '@/lib/prisma.ts';
import { exigirSesion } from '@/lib/permisos.ts';

const Factores = z.object({
  codigo: z.string().min(1),
  factores: z
    .array(z.coerce.number().min(0, 'Un factor no puede ser negativo').max(3, 'Un factor mayor a 300% no tiene sentido'))
    .min(1),
});

/**
 * Cambia la tabla de comisiones de un producto.
 *
 * Solo afecta a las pólizas que se emitan de aquí en adelante: cada póliza
 * guarda una copia de los factores con los que se vendió.
 */
export async function guardarFactores(datos: FormData): Promise<void> {
  const sesion = await exigirSesion();
  if (sesion.rol !== 'ADMIN') redirect('/');

  const codigo = String(datos.get('codigo') ?? '');
  const crudos = datos.getAll('factor').map((x) => String(x).replace(',', '.').trim());

  const leido = Factores.safeParse({
    codigo,
    // Los porcentajes se escriben como 65 y se guardan como 0.65.
    factores: crudos.filter((x) => x !== '').map((x) => Number(x) / 100),
  });
  if (!leido.success) return;

  const producto = await prisma.producto.findUnique({ where: { codigo: leido.data.codigo } });
  if (!producto) return;

  await prisma.producto.update({
    where: { codigo: leido.data.codigo },
    data: { factores: JSON.stringify(leido.data.factores) },
  });

  await prisma.auditoria.create({
    data: {
      usuarioId: sesion.id,
      accion: 'TABLA_COMISIONES_CAMBIADA',
      entidad: 'Producto',
      entidadId: leido.data.codigo,
      detalle: `Antes: ${producto.factores} · Ahora: ${JSON.stringify(leido.data.factores)}`,
    },
  });

  revalidatePath('/comisiones');
}
