import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { camposParaVariables, plantillaNueva } from '@/lib/datos/contratos.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { CamposPlantilla } from '../CamposPlantilla.tsx';
import { guardarPlantillaAccion } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevaPlantilla() {
  const ctx = await exigirPermiso('CONTRATOS');
  const campos = await camposParaVariables(ctx);
  return (
    <>
      <p className="miga">
        <Link href="/contratos">Contratos</Link> / <Link href="/contratos/plantillas">Plantillas</Link> / Nueva
      </p>
      <h1>Nueva plantilla</h1>
      <p className="subtitulo">Arranca con un ejemplo: cámbialo por el texto de tu negocio y revísalo con tu asesor legal.</p>
      <section className="panel relleno">
        <Formulario accion={guardarPlantillaAccion.bind(null, null)} boton="Guardar plantilla">
          <CamposPlantilla p={plantillaNueva()} campos={campos} />
        </Formulario>
      </section>
    </>
  );
}
