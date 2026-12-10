import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { camposDisponibles, CAMPOS_INICIALES } from '@/lib/datos/captura.ts';
import { personasActivas } from '@/lib/datos/agenda.ts';
import { EditorFormulario } from '../EditorFormulario.tsx';
import { guardarForm } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevoFormulario() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const [disponibles, personas] = await Promise.all([camposDisponibles(ctx), personasActivas(ctx)]);
  return (
    <>
      <p className="miga">
        <Link href="/captura/formularios">← Formularios</Link>
      </p>
      <h2>Nuevo formulario</h2>
      <EditorFormulario
        nuevo
        accion={guardarForm.bind(null, null)}
        disponibles={disponibles}
        personas={personas}
        inicial={{
          nombre: '',
          slug: '',
          titulo: '',
          descripcion: null,
          campos: CAMPOS_INICIALES,
          boton: 'Enviar',
          gracias: '¡Gracias! Te contactaremos pronto.',
          redirigirA: null,
          responsableId: null,
          etiquetas: [],
          activo: true,
        }}
      />
    </>
  );
}
