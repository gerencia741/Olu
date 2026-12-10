import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { BLOQUES_INICIALES, opcionesPagina } from '@/lib/datos/captura.ts';
import { EditorPagina } from '../EditorPagina.tsx';
import { guardarPag } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevaPagina() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const opciones = await opcionesPagina(ctx);
  const bloques = [...BLOQUES_INICIALES];
  if (opciones.formularios[0]) bloques.push({ tipo: 'FORMULARIO', formularioId: opciones.formularios[0].id });
  return (
    <>
      <p className="miga">
        <Link href="/captura/paginas">← Páginas</Link>
      </p>
      <h2>Nueva página</h2>
      <p className="tenue">Se guarda como borrador. Revísala con «Vista previa» y publícala cuando esté lista.</p>
      <EditorPagina
        nuevo
        accion={guardarPag.bind(null, null)}
        opciones={opciones}
        inicial={{ nombre: '', slug: '', titulo: '', color: '#4b2c7e', bloques }}
      />
    </>
  );
}
