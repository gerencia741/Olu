import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { datosEditorRecurrente } from '@/lib/datos/cobros-recurrentes.ts';
import { diaLocal } from '@/nucleo/fechas.ts';
import { EditorDocumento } from '../../EditorDocumento.tsx';
import { CamposRecurrente } from '../CamposRecurrente.tsx';
import { guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevoRecurrente({ searchParams }: { searchParams: Promise<{ contacto?: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const sp = await searchParams;
  const d = await datosEditorRecurrente(ctx, sp.contacto);
  const contacto = d.contactos.find((c) => c.id === d.inicial.contactoId);
  const hoy = diaLocal(new Date(), ctx.empresa.zonaHoraria);

  return (
    <>
      <p className="miga">
        <Link href="/cobros/recurrentes">Cobros recurrentes</Link> / Nuevo
      </p>
      <h1>Nuevo cobro recurrente</h1>
      {!contacto ? (
        <form className="formulario panel relleno" method="get">
          <div className="campo">
            <label htmlFor="n-contacto">¿A quién se le cobra?</label>
            <select id="n-contacto" name="contacto" required defaultValue="">
              <option value="" disabled>
                Elige un contacto
              </option>
              {d.contactos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                  {c.email ? ` · ${c.email}` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="fila-acciones">
            <button type="submit">Seguir</button>
          </div>
        </form>
      ) : (
        <EditorDocumento
          accion={guardar.bind(null, null)}
          tipo="COBRO"
          contacto={{ id: contacto.id, nombre: contacto.nombre }}
          oportunidades={d.oportunidades}
          productos={d.productos}
          moneda={ctx.empresa.moneda}
          inicial={{ ...d.inicial, notas: '', venceEn: '' }}
          recurrente={{
            boton: 'Guardar y activar',
            campos: (
              <CamposRecurrente
                inicial={{ frecuencia: 'MENSUAL', diaInicio: hoy, cuotas: '', diasParaPagar: '5', canalId: d.canales[0]?.id ?? '', mensaje: '', plantilla: '', cobroAutomatico: d.conStripe }}
                canales={d.canales}
                conStripe={d.conStripe}
                yaEmpezo={false}
                hoy={hoy}
              />
            ),
          }}
        />
      )}
    </>
  );
}
