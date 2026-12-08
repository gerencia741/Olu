import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { cargarContacto } from '@/lib/datos/contactos.ts';
import { dinero, ETIQUETA_ESTADO, fecha } from '@/lib/formato.ts';
import { FormularioContacto } from '../FormularioContacto.tsx';
import { eliminar } from '../acciones.ts';
import { Historial } from '../../actividades/Historial.tsx';
import { NuevaActividad } from '../../actividades/NuevaActividad.tsx';

export const dynamic = 'force-dynamic';

export default async function FichaContacto({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirContexto();
  const datos = await cargarContacto(ctx, id);
  if (!datos) notFound();
  const { contacto: c, oportunidades, defs, responsables, actividades } = datos;

  return (
    <>
      <p className="miga"><Link href="/contactos">← Contactos</Link></p>
      <div className="encabezado-pagina">
        <div>
          <h1>{`${c.nombres} ${c.apellidos}`.trim()}</h1>
          <p className="subtitulo">Contacto desde {fecha(c.creadoEn)}</p>
        </div>
        <Link href={`/oportunidades/nueva?contacto=${c.id}`} className="boton">
          Nueva oportunidad
        </Link>
      </div>

      <div className="dos-columnas">
        <section>
          <h2 style={{ marginTop: 0 }}>Datos</h2>
          <FormularioContacto id={c.id} defs={defs} responsables={responsables} miMembresia={ctx.membresiaId} contacto={c} />
          {puede(ctx, 'ELIMINAR') && (
            <form action={eliminar.bind(null, c.id)} style={{ marginTop: 28 }}>
              <button type="submit" className="peligro">Eliminar contacto y sus oportunidades</button>
            </form>
          )}
        </section>

        <section>
          <h2 style={{ marginTop: 0 }}>Oportunidades</h2>
          <div className="panel">
            {oportunidades.length === 0 ? (
              <p className="vacio">Sin oportunidades todavía.</p>
            ) : (
              <table>
                <tbody>
                  {oportunidades.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <Link href={`/oportunidades/${o.id}`}>{o.titulo}</Link>
                        <div className="tenue">
                          {o.embudo} · {o.etapa}
                        </div>
                      </td>
                      <td>
                        <span className={`etiqueta ${o.estado}`}>{ETIQUETA_ESTADO[o.estado]}</span>
                      </td>
                      <td className="num">{dinero(o.valor, ctx.empresa.moneda)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <h2>Actividad</h2>
          <NuevaActividad
            contactoId={c.id}
            oportunidades={oportunidades.filter((o) => o.estado === 'ABIERTA').map((o) => ({ id: o.id, titulo: o.titulo }))}
            responsables={responsables}
            miMembresia={ctx.membresiaId}
          />
          <Historial actividades={actividades} zona={ctx.empresa.zonaHoraria} />
        </section>
      </div>
    </>
  );
}
