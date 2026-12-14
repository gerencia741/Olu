import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { datosNuevoContrato } from '@/lib/datos/contratos.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { crear } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevoContrato({ searchParams }: { searchParams: Promise<{ contacto?: string; oportunidad?: string; cotizacion?: string }> }) {
  const ctx = await exigirPermiso('CONTRATOS');
  const sp = await searchParams;
  const d = await datosNuevoContrato(ctx, { contactoId: sp.contacto, oportunidadId: sp.oportunidad, cotizacionId: sp.cotizacion });
  const contacto = d.contactos.find((c) => c.id === d.inicial.contactoId);

  return (
    <>
      <p className="miga">
        <Link href="/contratos">Contratos</Link> / Nuevo
      </p>
      <h1>Nuevo contrato</h1>

      {!contacto ? (
        <section className="panel relleno" style={{ maxWidth: 560 }}>
          <h2>¿Para quién es?</h2>
          {d.contactos.length ? (
            <form method="get" className="formulario">
              <div className="campo">
                <label htmlFor="n-contacto">Contacto</label>
                <select id="n-contacto" name="contacto" required defaultValue="">
                  <option value="" disabled>
                    Elige un contacto
                  </option>
                  {d.contactos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <button type="submit">Seguir</button>
            </form>
          ) : (
            <p className="tenue">
              No tienes contactos todavía. <Link href="/contactos/nuevo">Crea uno</Link> primero.
            </p>
          )}
        </section>
      ) : (
        <section className="panel relleno" style={{ maxWidth: 560 }}>
          <p>
            Para <strong>{contacto.nombre}</strong> · <Link href="/contratos/nuevo">cambiar</Link>
          </p>
          <Formulario accion={crear} boton="Crear borrador">
            <input type="hidden" name="contactoId" value={contacto.id} />
            <div className="campo">
              <label htmlFor="n-plantilla">Plantilla</label>
              <select id="n-plantilla" name="plantillaId" defaultValue={d.plantillas[0]?.id ?? ''}>
                {d.plantillas.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nombre}
                  </option>
                ))}
                <option value="">En blanco</option>
              </select>
              <span className="ayuda">
                Los datos del contacto se llenan solos. Después puedes cambiar el texto antes de mandarlo. <Link href="/contratos/plantillas">Ver plantillas</Link>
              </span>
            </div>
            <div className="campo">
              <label htmlFor="n-cotizacion">Cotización (opcional)</label>
              <select id="n-cotizacion" name="cotizacionId" defaultValue={d.inicial.cotizacionId}>
                <option value="">Ninguna</option>
                {d.cotizaciones.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.nombre}
                  </option>
                ))}
              </select>
              <span className="ayuda">Llena {'{{cotizacion_total}}'}, {'{{cotizacion_numero}}'} y {'{{cotizacion_detalle}}'}.</span>
            </div>
            <div className="campo">
              <label htmlFor="n-oportunidad">Oportunidad (opcional)</label>
              <select id="n-oportunidad" name="oportunidadId" defaultValue={d.inicial.oportunidadId}>
                <option value="">Ninguna</option>
                {d.oportunidades.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.titulo}
                  </option>
                ))}
              </select>
              <span className="ayuda">Las automatizaciones de «se firma un contrato» la usan (por ejemplo, para moverla a ganada).</span>
            </div>
          </Formulario>
        </section>
      )}
    </>
  );
}
