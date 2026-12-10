import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { polizaDeOportunidad } from '@/lib/datos/polizas.ts';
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
  const seguro = await polizaDeOportunidad(ctx, id);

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
        {seguro &&
          (seguro.poliza ? (
            <Link href={`/polizas/${seguro.poliza.id}`} className="boton secundario">
              Póliza {seguro.poliza.numero}
            </Link>
          ) : (
            <Link href={`/polizas/nueva?oportunidad=${o.id}`} className={o.estado === 'GANADA' ? 'boton' : 'boton secundario'}>
              Registrar póliza
            </Link>
          ))}
        {puede(ctx, 'COBROS') && (
          <div className="fila-acciones">
            <Link href={`/cobros/nuevo?tipo=COTIZACION&oportunidad=${o.id}`} className="boton secundario">
              Cotizar
            </Link>
            <Link href={`/cobros/nuevo?tipo=COBRO&oportunidad=${o.id}`} className="boton secundario">
              Cobrar
            </Link>
          </div>
        )}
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
