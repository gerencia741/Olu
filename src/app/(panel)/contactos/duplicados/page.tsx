import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { buscarDuplicados } from '@/lib/datos/listas.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { fusionar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaDuplicados() {
  const ctx = await exigirPermiso('ELIMINAR');
  const grupos = await buscarDuplicados(ctx);

  return (
    <>
      <p className="miga">
        <Link href="/contactos">← Contactos</Link>
      </p>
      <h1>Contactos duplicados</h1>
      <p className="subtitulo">
        Personas con el mismo correo o teléfono. Al fusionar, todo (oportunidades, conversaciones, citas, pólizas, historial) pasa al
        principal y los demás se borran.
      </p>
      <div className="panel">
        {grupos.length === 0 ? (
          <p className="vacio">No hay duplicados. 🎉</p>
        ) : (
          grupos.map((g) => (
            <div key={g.contactos.map((c) => c.id).join()} className="grupo-duplicado">
              <p>
                <strong>{g.motivo}</strong>
              </p>
              <Formulario accion={fusionar} boton="Fusionar en el principal">
                <table>
                  <thead>
                    <tr>
                      <th>Principal</th>
                      <th>Juntar</th>
                      <th>Nombre</th>
                      <th>Contacto</th>
                      <th>Responsable</th>
                      <th className="num">Oport.</th>
                      <th className="num">Conv.</th>
                      <th>Creado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {g.contactos.map((c, i) => (
                      <tr key={c.id}>
                        <td className="celda-marca">
                          <input type="radio" name="principal" value={c.id} defaultChecked={i === 0} aria-label={`${c.nombre} como principal`} />
                        </td>
                        <td className="celda-marca">
                          <input type="checkbox" name="ids" value={c.id} defaultChecked aria-label={`Juntar a ${c.nombre}`} />
                        </td>
                        <td>
                          <Link href={`/contactos/${c.id}`}>{c.nombre}</Link>
                          {c.origen && <div className="tenue">{c.origen}</div>}
                        </td>
                        <td style={{ fontSize: 13 }}>
                          {c.email ?? '—'}
                          {c.telefono && <div className="tenue">{c.telefono}</div>}
                        </td>
                        <td>{c.responsable ?? <span className="tenue">Sin asignar</span>}</td>
                        <td className="num">{c.oportunidades}</td>
                        <td className="num">{c.conversaciones}</td>
                        <td className="tenue">{mostrarFechaHora(c.creadoEn, ctx.empresa.zonaHoraria)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Formulario>
            </div>
          ))
        )}
      </div>
    </>
  );
}
