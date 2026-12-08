import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { listarContactos } from '@/lib/datos/contactos.ts';
import { mostrar } from '@/nucleo/campos.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaContactos({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const ctx = await exigirContexto();
  const { defs, contactos } = await listarContactos(ctx, q);
  // En la tabla, los dos primeros campos personalizados que no sean texto largo.
  const columnas = defs.filter((d) => d.tipo !== 'TEXTO_LARGO').slice(0, 2);

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Contactos</h1>
          <p className="subtitulo">
            {contactos.length} contacto{contactos.length === 1 ? '' : 's'}
            {q && ` que coinciden con "${q}"`}.
          </p>
        </div>
        <Link href="/contactos/nuevo" className="boton">
          Nuevo contacto
        </Link>
      </div>

      <form className="busqueda" role="search">
        <input name="q" defaultValue={q} placeholder="Buscar por nombre, correo, teléfono o etiqueta" />
        <button type="submit" className="secundario">Buscar</button>
      </form>

      <div className="panel">
        {contactos.length === 0 ? (
          <p className="vacio">
            {q ? 'Nada coincide con la búsqueda.' : <>Todavía no hay contactos. <Link href="/contactos/nuevo">Crea el primero</Link>.</>}
          </p>
        ) : (
          <div className="tabla-desplazable">
            <table>
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>Contacto</th>
                  {columnas.map((d) => (
                    <th key={d.clave}>{d.etiqueta}</th>
                  ))}
                  <th>Responsable</th>
                  <th className="num">Abiertas</th>
                </tr>
              </thead>
              <tbody>
                {contactos.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <Link href={`/contactos/${c.id}`}>
                        <strong>{c.nombre}</strong>
                      </Link>
                      {(c.origen || c.etiquetas.length > 0) && (
                        <div className="tenue">
                          {[c.origen, ...c.etiquetas].filter(Boolean).join(' · ')}
                        </div>
                      )}
                    </td>
                    <td style={{ fontSize: 13 }}>
                      {c.email ?? '—'}
                      {c.telefono && <div className="tenue">{c.telefono}</div>}
                    </td>
                    {columnas.map((d) => (
                      <td key={d.clave}>{mostrar(d, c.campos[d.clave], ctx.empresa.moneda)}</td>
                    ))}
                    <td>{c.responsable ?? <span className="tenue">Sin asignar</span>}</td>
                    <td className="num">{c.abiertas}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}
