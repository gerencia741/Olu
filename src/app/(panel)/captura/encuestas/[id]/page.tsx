import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { camposDisponibles } from '@/lib/datos/captura.ts';
import { cargarEncuesta } from '@/lib/datos/encuestas.ts';
import { personasActivas } from '@/lib/datos/agenda.ts';
import { EditorEncuesta } from '../EditorEncuesta.tsx';
import { EnlacePublico } from '../../Enlace.tsx';
import { borrarEnc, guardarEnc } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarEncuesta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirPermiso('CONFIGURAR');
  const [e, disponibles, personas] = await Promise.all([cargarEncuesta(ctx, id), camposDisponibles(ctx), personasActivas(ctx)]);
  if (!e) notFound();
  return (
    <>
      <p className="miga">
        <Link href="/captura/encuestas">← Encuestas</Link>
      </p>
      <div className="encabezado-pagina">
        <h2>{e.nombre}</h2>
        <div className="fila-acciones">
          <Link href={`/captura/encuestas/${e.id}/resultados`} className="boton secundario">
            Ver resultados
          </Link>
          <form action={borrarEnc.bind(null, e.id)}>
            <button type="submit" className="peligro">
              Eliminar
            </button>
          </form>
        </div>
      </div>
      <EnlacePublico ruta={e.ruta} incrustar activo={e.activo} />
      <EditorEncuesta nueva={false} accion={guardarEnc.bind(null, e.id)} inicial={e} disponibles={disponibles} personas={personas} />
    </>
  );
}
