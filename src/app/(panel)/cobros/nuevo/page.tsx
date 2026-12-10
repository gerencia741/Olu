import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { datosEditor } from '@/lib/datos/cobros.ts';
import { EditorDocumento } from '../EditorDocumento.tsx';
import { guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevoDocumento({ searchParams }: { searchParams: Promise<{ tipo?: string; contacto?: string; oportunidad?: string }> }) {
  const ctx = await exigirPermiso('COBROS');
  const sp = await searchParams;
  const tipo = sp.tipo === 'COTIZACION' ? 'COTIZACION' : 'COBRO';
  const nombre = tipo === 'COTIZACION' ? 'Nueva cotización' : 'Nuevo cobro';
  const d = await datosEditor(ctx, { contactoId: sp.contacto, oportunidadId: sp.oportunidad });
  const contacto = d.contactos.find((c) => c.id === d.inicial.contactoId);

  return (
    <>
      <p className="miga">
        <Link href={`/cobros?tipo=${tipo}`}>{tipo === 'COTIZACION' ? 'Cotizaciones' : 'Cobros'}</Link> / {nombre}
      </p>
      <h1>{nombre}</h1>
      {!contacto ? (
        <form className="formulario panel relleno" method="get">
          <input type="hidden" name="tipo" value={tipo} />
          <div className="campo">
            <label htmlFor="n-contacto">¿Para quién?</label>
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
          accion={guardar.bind(null, null, tipo)}
          tipo={tipo}
          contacto={{ id: contacto.id, nombre: contacto.nombre }}
          oportunidades={d.oportunidades}
          productos={d.productos}
          moneda={ctx.empresa.moneda}
          inicial={{ ...d.inicial, notas: '', venceEn: '' }}
        />
      )}
    </>
  );
}
