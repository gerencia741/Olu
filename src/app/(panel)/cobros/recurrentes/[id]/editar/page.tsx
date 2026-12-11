import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarRecurrente, datosEditorRecurrente } from '@/lib/datos/cobros-recurrentes.ts';
import { diaLocal } from '@/nucleo/fechas.ts';
import { EditorDocumento } from '../../../EditorDocumento.tsx';
import { CamposRecurrente } from '../../CamposRecurrente.tsx';
import { guardar } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarRecurrente({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const { id } = await params;
  const r = await cargarRecurrente(ctx, id);
  if (!r || r.estado === 'CANCELADO' || r.estado === 'TERMINADO') notFound();
  const d = await datosEditorRecurrente(ctx, r.contactoId);

  return (
    <>
      <p className="miga">
        <Link href="/cobros/recurrentes">Cobros recurrentes</Link> / <Link href={`/cobros/recurrentes/${r.id}`}>{r.titulo}</Link> / Editar
      </p>
      <h1>Editar cobro recurrente</h1>
      <p className="subtitulo">Los cambios valen para los próximos cobros; los que ya salieron no cambian.</p>
      <EditorDocumento
        accion={guardar.bind(null, r.id)}
        tipo="COBRO"
        contacto={{ id: r.contactoId, nombre: r.contactoNombre }}
        oportunidades={d.oportunidades}
        productos={d.productos}
        moneda={r.moneda}
        inicial={{ oportunidadId: r.oportunidadId ?? '', titulo: r.titulo, notas: r.notas, venceEn: '', lineas: r.lineas }}
        recurrente={{
          boton: 'Guardar',
          campos: (
            <CamposRecurrente
              inicial={{
                frecuencia: r.frecuencia,
                diaInicio: r.diaInicio,
                cuotas: r.cuotas ? String(r.cuotas) : '',
                diasParaPagar: String(r.diasParaPagar),
                canalId: r.canalId ?? '',
                mensaje: r.mensaje,
                plantilla: r.plantilla,
                cobroAutomatico: r.cobroAutomatico,
              }}
              canales={d.canales}
              conStripe={d.conStripe || r.cobroAutomatico}
              yaEmpezo={r.emitidos > 0}
              hoy={diaLocal(new Date(), ctx.empresa.zonaHoraria)}
            />
          ),
        }}
      />
    </>
  );
}
