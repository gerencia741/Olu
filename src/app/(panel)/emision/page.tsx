import { exigirSesion } from '@/lib/permisos.ts';
import { prisma } from '@/lib/prisma.ts';
import { FormularioEmision } from './formulario.tsx';

export const dynamic = 'force-dynamic';

export default async function PaginaEmision() {
  await exigirSesion();

  const productos = await prisma.producto.findMany({
    where: { activo: true },
    orderBy: { nombre: 'asc' },
    select: { codigo: true, nombre: true, modalidad: true, plazoAnios: true },
  });

  return (
    <>
      <h1>Nueva emisión</h1>
      <p className="subtitulo">
        Llena los datos tal como están en la póliza y adjunta el PDF para que el sistema los
        verifique.
      </p>
      <FormularioEmision productos={productos} />
    </>
  );
}
