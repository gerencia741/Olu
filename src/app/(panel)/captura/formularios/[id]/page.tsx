import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { camposDisponibles, cargarFormulario, enviosDeFormulario } from '@/lib/datos/captura.ts';
import { personasActivas } from '@/lib/datos/agenda.ts';
import { haceCuanto } from '@/nucleo/fechas.ts';
import { EditorFormulario } from '../EditorFormulario.tsx';
import { EnlacePublico } from '../../Enlace.tsx';
import { borrarForm, guardarForm } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarFormulario({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirPermiso('CONFIGURAR');
  const [f, disponibles, personas, envios] = await Promise.all([
    cargarFormulario(ctx, id),
    camposDisponibles(ctx),
    personasActivas(ctx),
    enviosDeFormulario(ctx, id),
  ]);
  if (!f) notFound();
  const ahora = new Date();
  return (
    <>
      <p className="miga">
        <Link href="/captura/formularios">← Formularios</Link>
      </p>
      <div className="encabezado-pagina">
        <h2>{f.nombre}</h2>
        <form action={borrarForm.bind(null, f.id)}>
          <button type="submit" className="peligro">Eliminar</button>
        </form>
      </div>
      <EnlacePublico ruta={f.ruta} incrustar activo={f.activo} />
      <div className="dos-columnas">
        <section>
          <EditorFormulario nuevo={false} accion={guardarForm.bind(null, f.id)} inicial={f} disponibles={disponibles} personas={personas} />
        </section>
        <section>
          <h3 style={{ marginTop: 0 }}>Últimas respuestas</h3>
          {envios.length === 0 ? (
            <p className="vacio panel">Todavía nadie lo llenó.</p>
          ) : (
            <ul className="envios">
              {envios.map((e) => (
                <li key={e.id} className="panel">
                  <header>
                    {e.contacto ? <Link href={`/contactos/${e.contacto.id}`}>{e.contacto.nombre}</Link> : <span>Contacto eliminado</span>}
                    <span className="tenue">{haceCuanto(e.creadoEn, ahora, ctx.empresa.zonaHoraria)}</span>
                  </header>
                  <dl>
                    {e.respuestas.map((r, i) => (
                      <div key={i}>
                        <dt>{r.etiqueta}</dt>
                        <dd>{r.valor}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
