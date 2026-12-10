import { redirect } from 'next/navigation';
import Link from 'next/link';
import { exigirPermiso, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { datosEditor } from '@/lib/datos/campanas.ts';
import { Editor } from '../Editor.tsx';
import { guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevaCampana() {
  const ctx = await exigirPermiso('CAMPANAS');
  if (!tieneAutomatizaciones(ctx)) redirect('/campanas');
  const opciones = await datosEditor(ctx);
  return (
    <>
      <p className="miga">
        <Link href="/campanas">← Campañas</Link>
      </p>
      <h1>Nueva campaña</h1>
      <p className="subtitulo">Se guarda como borrador. Antes de enviarla ves a cuántos contactos llega.</p>
      <div className="panel relleno">
        <Editor
          inicial={{ nombre: '', canalId: '', asunto: '', texto: '', plantilla: '', idioma: 'es', parametros: [], plantillaCorreoId: '', segmento: { etiquetas: [], origen: null, responsableId: null, listaId: null } }}
          opciones={opciones}
          accion={guardar.bind(null, null)}
        />
      </div>
    </>
  );
}
