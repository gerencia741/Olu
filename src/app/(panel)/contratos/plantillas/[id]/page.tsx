import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { camposParaVariables, cargarPlantilla } from '@/lib/datos/contratos.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { EliminarConAviso } from '@/componentes/EliminarConAviso.tsx';
import { CamposPlantilla } from '../CamposPlantilla.tsx';
import { eliminarPlantillaAccion, guardarPlantillaAccion } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarPlantilla({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('CONTRATOS');
  const { id } = await params;
  const [p, campos] = await Promise.all([cargarPlantilla(ctx, id), camposParaVariables(ctx)]);
  if (!p) notFound();
  return (
    <>
      <p className="miga">
        <Link href="/contratos">Contratos</Link> / <Link href="/contratos/plantillas">Plantillas</Link> / {p.nombre}
      </p>
      <div className="encabezado-pagina">
        <h1>{p.nombre}</h1>
        <Link className="boton" href={`/contratos/nuevo`}>
          Usar en un contrato
        </Link>
      </div>
      <p className="subtitulo">Los cambios valen para los contratos nuevos; los que ya se crearon conservan su texto.</p>
      <section className="panel relleno">
        <Formulario accion={guardarPlantillaAccion.bind(null, p.id)} boton="Guardar cambios">
          <CamposPlantilla p={p} campos={campos} />
        </Formulario>
        <EliminarConAviso accion={eliminarPlantillaAccion.bind(null, p.id)} pregunta="¿Eliminar esta plantilla? Los contratos que salieron de ella no cambian." texto="Eliminar plantilla" />
      </section>
    </>
  );
}
