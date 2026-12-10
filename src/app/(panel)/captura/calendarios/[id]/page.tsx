import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarCalendario, personasActivas } from '@/lib/datos/agenda.ts';
import { FormularioCalendario } from '../FormularioCalendario.tsx';
import { EnlacePublico } from '../../Enlace.tsx';
import { borrarCal } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarCalendario({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirPermiso('CONFIGURAR');
  const [c, personas] = await Promise.all([cargarCalendario(ctx, id), personasActivas(ctx)]);
  if (!c) notFound();
  return (
    <>
      <p className="miga">
        <Link href="/captura/calendarios">← Calendarios</Link>
      </p>
      <div className="encabezado-pagina">
        <h2>{c.nombre}</h2>
        <form action={borrarCal.bind(null, c.id)}>
          <button type="submit" className="peligro">Eliminar</button>
        </form>
      </div>
      <EnlacePublico ruta={c.ruta} activo={c.activo} />
      <FormularioCalendario id={c.id} c={c} personas={personas} />
    </>
  );
}
