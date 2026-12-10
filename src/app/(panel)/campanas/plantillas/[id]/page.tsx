import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { exigirPermiso, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { cargarPlantillaCorreo } from '@/lib/datos/plantillas-correo.ts';
import { EliminarConAviso } from '@/componentes/EliminarConAviso.tsx';
import { EditorCorreo } from '../EditorCorreo.tsx';
import { duplicar, eliminar, guardar, probar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PlantillaCorreo({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('CAMPANAS');
  if (!tieneAutomatizaciones(ctx)) redirect('/campanas');
  const { id } = await params;
  const p = await cargarPlantillaCorreo(ctx, id);
  if (!p) notFound();

  return (
    <>
      <p className="miga">
        <Link href="/campanas/plantillas">← Correos con diseño</Link>
      </p>
      <div className="encabezado-pagina">
        <h1>{p.nombre}</h1>
        <div className="fila-acciones">
          <form action={duplicar.bind(null, p.id)}>
            <button type="submit" className="secundario">
              Duplicar
            </button>
          </form>
          <EliminarConAviso accion={eliminar.bind(null, p.id)} pregunta="¿Eliminar esta plantilla? Las campañas ya enviadas o programadas no cambian." />
        </div>
      </div>
      <EditorCorreo
        inicial={{ nombre: p.nombre, asunto: p.asunto, diseno: p.diseno }}
        empresa={ctx.empresa.nombre}
        guardar={guardar.bind(null, p.id)}
        probar={probar.bind(null, p.id)}
      />
    </>
  );
}
