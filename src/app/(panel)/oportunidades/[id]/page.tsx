import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { cargarOportunidad } from '@/lib/datos/oportunidades.ts';
import { ETIQUETA_ESTADO } from '@/lib/formato.ts';
import { FormularioOportunidad } from '../FormularioOportunidad.tsx';
import { eliminar } from '../acciones.ts';
import { Historial } from '../../actividades/Historial.tsx';
import { NuevaActividad } from '../../actividades/NuevaActividad.tsx';

export const dynamic = 'force-dynamic';

export default async function FichaOportunidad({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirContexto();
  const d = await cargarOportunidad(ctx, id);
  if (!d) notFound();
  const { oportunidad: o, actividades, ...opciones } = d;

  return (
    <>
      <p className="miga"><Link href="/oportunidades">← Oportunidades</Link></p>
      <div className="encabezado-pagina">
        <div>
          <h1>{o.titulo}</h1>
          <p className="subtitulo">
            <Link href={`/contactos/${o.contactoId}`}>{o.contacto}</Link> · {o.etapa}{' '}
            <span className={`etiqueta ${o.estado}`}>{ETIQUETA_ESTADO[o.estado]}</span>
          </p>
        </div>
      </div>

      <div className="dos-columnas">
        <section>
          <h2 style={{ marginTop: 0 }}>Datos</h2>
          <FormularioOportunidad id={o.id} moneda={ctx.empresa.moneda} miMembresia={ctx.membresiaId} {...opciones} inicial={o} />
          {puede(ctx, 'ELIMINAR') && (
            <form action={eliminar.bind(null, o.id)} style={{ marginTop: 28 }}>
              <button type="submit" className="peligro">Eliminar oportunidad</button>
            </form>
          )}
        </section>

        <section>
          <h2 style={{ marginTop: 0 }}>Actividad</h2>
          <NuevaActividad contactoId={o.contactoId} oportunidadId={o.id} responsables={opciones.responsables} miMembresia={ctx.membresiaId} />
          <Historial actividades={actividades} zona={ctx.empresa.zonaHoraria} mostrarOportunidad={false} />
        </section>
      </div>
    </>
  );
}
