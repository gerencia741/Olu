import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarDocumento, datosEditor } from '@/lib/datos/cobros.ts';
import { fechaParaInput } from '@/lib/datos/actividades.ts';
import { EditorDocumento } from '../../EditorDocumento.tsx';
import { guardar } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarDocumento({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const { id } = await params;
  const d = await cargarDocumento(ctx, id);
  if (!d) notFound();
  if (d.estado !== 'BORRADOR') redirect(`/cobros/${id}`);
  const e = await datosEditor(ctx, {});

  return (
    <>
      <p className="miga">
        <Link href={`/cobros/${id}`}>{d.numeroVisible}</Link> / Editar
      </p>
      <h1>Editar {d.numeroVisible}</h1>
      <EditorDocumento
        accion={guardar.bind(null, id, d.tipo)}
        tipo={d.tipo}
        contacto={{ id: d.contacto.id, nombre: `${d.contacto.nombres} ${d.contacto.apellidos}`.trim() }}
        oportunidades={d.oportunidades}
        productos={e.productos}
        moneda={d.moneda}
        inicial={{ oportunidadId: d.oportunidadId ?? '', titulo: d.titulo, notas: d.notas, venceEn: fechaParaInput(ctx, d.venceEn).slice(0, 10), lineas: d.lineas }}
      />
    </>
  );
}
