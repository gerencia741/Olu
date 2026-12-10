import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { exigirPermiso, puede, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { cargarAutomatizacion, opcionesEditor } from '@/lib/datos/automatizaciones.ts';
import { esDisparador, type Definicion } from '@/automatizaciones/reglas.ts';
import { haceCuanto, mostrarFechaHora } from '@/nucleo/fechas.ts';
import { Editor } from '../Editor.tsx';
import { activar, detener, eliminar, guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

const ESTADOS: Record<string, string> = {
  EN_CURSO: 'En curso',
  ESPERANDO: 'Esperando',
  TERMINADA: 'Completada',
  DETENIDA: 'Detenida',
  FALLIDA: 'Con error',
};

export default async function PaginaAutomatizacion({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('CONFIGURAR');
  if (!tieneAutomatizaciones(ctx)) redirect('/automatizaciones');
  const { id } = await params;
  const [datos, opciones] = await Promise.all([cargarAutomatizacion(ctx, id), opcionesEditor(ctx)]);
  if (!datos) notFound();
  const { automatizacion: a, ejecuciones } = datos;
  const inicial: Definicion = {
    nombre: a.nombre,
    disparador: esDisparador(a.disparador) ? a.disparador : 'CONTACTO_CREADO',
    filtro: a.filtro,
    pasos: a.pasos,
    unaVezPorContacto: a.unaVezPorContacto,
  };
  const zona = ctx.empresa.zonaHoraria;
  const ahora = new Date();

  return (
    <>
      <p className="miga">
        <Link href="/automatizaciones">← Automatizaciones</Link>
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>{a.nombre}</h1>
          <p className="subtitulo">{a.activa ? 'Activa: corre con cada evento que coincida.' : 'Pausada: no empieza con nadie.'}</p>
        </div>
        <div className="fila-acciones">
          <form action={activar.bind(null, a.id, !a.activa)}>
            <button type="submit" className={a.activa ? 'secundario' : undefined}>
              {a.activa ? 'Pausar' : 'Activar'}
            </button>
          </form>
          {puede(ctx, 'ELIMINAR') && (
            <form action={eliminar.bind(null, a.id)}>
              <button type="submit" className="peligro">Eliminar</button>
            </form>
          )}
        </div>
      </div>

      <div className="dos-columnas">
        <section>
          <Editor key={JSON.stringify(inicial)} inicial={inicial} opciones={opciones} accion={guardar.bind(null, a.id)} />
        </section>
        <section>
          <h2 style={{ marginTop: 0 }}>Últimos contactos que la recorrieron</h2>
          {ejecuciones.length === 0 ? (
            <p className="vacio panel">Todavía nadie. {a.activa ? '' : 'Actívala para que empiece.'}</p>
          ) : (
            <ul className="ejecuciones">
              {ejecuciones.map((x) => (
                <li key={x.id} className={`ejecucion ${x.estado}`}>
                  <details>
                    <summary>
                      <Link href={`/contactos/${x.contacto.id}`}>{x.contacto.nombre}</Link>
                      <span className={`etiqueta estado-${x.estado}`}>{ESTADOS[x.estado] ?? x.estado}</span>
                      <span className="tenue">{haceCuanto(x.creadoEn, ahora, zona)}</span>
                    </summary>
                    <ol className="registro">
                      {x.registro.map((n, i) => (
                        <li key={i} className={n.resultado}>
                          <strong>
                            {n.paso + 1}. {n.tipo}
                          </strong>{' '}
                          {n.resultado === 'espera' ? `Espera hasta ${mostrarFechaHora(new Date(n.detalle.replace('Hasta ', '')), zona)}` : n.detalle}
                        </li>
                      ))}
                    </ol>
                    {x.estado === 'ESPERANDO' && x.proximaEn && (
                      <p className="tenue">Sigue el {mostrarFechaHora(x.proximaEn, zona)}.</p>
                    )}
                    {(x.estado === 'ESPERANDO' || x.estado === 'EN_CURSO') && (
                      <form action={detener.bind(null, x.id, a.id)}>
                        <button type="submit" className="enlace">Sacar a este contacto</button>
                      </form>
                    )}
                  </details>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
