import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { camposDisponibles } from '@/lib/datos/captura.ts';
import { personasActivas } from '@/lib/datos/agenda.ts';
import { EJEMPLO } from '@/encuestas/reglas.ts';
import { EditorEncuesta } from '../EditorEncuesta.tsx';
import { guardarEnc } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevaEncuesta() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const [disponibles, personas] = await Promise.all([camposDisponibles(ctx), personasActivas(ctx)]);
  return (
    <>
      <p className="miga">
        <Link href="/captura/encuestas">← Encuestas</Link>
      </p>
      <h2>Nueva encuesta</h2>
      <p className="tenue">Empieza con un ejemplo para calificar prospectos: cámbialo a tu gusto.</p>
      <EditorEncuesta
        nueva
        accion={guardarEnc.bind(null, null)}
        disponibles={disponibles}
        personas={personas}
        inicial={{
          nombre: '',
          slug: '',
          titulo: '',
          descripcion: null,
          preguntas: EJEMPLO.preguntas,
          resultados: EJEMPLO.resultados,
          pedirDatos: true,
          gracias: '¡Gracias por responder!',
          responsableId: null,
          etiquetas: [],
          activo: true,
        }}
      />
    </>
  );
}
