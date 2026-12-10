import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarPagina, opcionesPagina } from '@/lib/datos/captura.ts';
import { EditorPagina } from '../EditorPagina.tsx';
import { EnlacePublico } from '../../Enlace.tsx';
import { borrarPag, guardarPag, publicar } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarPagina({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirPermiso('CONFIGURAR');
  const [p, opciones] = await Promise.all([cargarPagina(ctx, id), opcionesPagina(ctx)]);
  if (!p) notFound();
  return (
    <>
      <p className="miga">
        <Link href="/captura/paginas">← Páginas</Link>
      </p>
      <div className="encabezado-pagina">
        <div>
          <h2>{p.nombre}</h2>
          <p className="tenue">
            {p.publicada ? 'Publicada' : 'Borrador: nadie la ve todavía'} · {p.visitas} visita{p.visitas === 1 ? '' : 's'}
          </p>
        </div>
        <div className="fila-botones">
          <Link href={`/vista-previa/${p.id}`} className="boton secundario" target="_blank">
            Vista previa
          </Link>
          <form action={publicar.bind(null, p.id, !p.publicada)}>
            <button type="submit">{p.publicada ? 'Despublicar' : 'Publicar'}</button>
          </form>
          <form action={borrarPag.bind(null, p.id)}>
            <button type="submit" className="peligro">Eliminar</button>
          </form>
        </div>
      </div>
      <EnlacePublico ruta={p.ruta} activo={p.publicada} />
      <EditorPagina nuevo={false} accion={guardarPag.bind(null, p.id)} opciones={opciones} inicial={p} />
    </>
  );
}
