import Link from 'next/link';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { listarContactos, POR_PAGINA } from '@/lib/datos/contactos.ts';
import { opcionesFiltro } from '@/lib/datos/listas.ts';
import { mostrar } from '@/nucleo/campos.ts';
import { describirFiltro, filtroActivo, filtroAParams, filtroDesdeParams } from '@/contactos/filtros.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { BarraLote } from './Lote.tsx';
import { eliminarListaAccion, guardarListaAccion, lote } from './acciones.ts';

export const dynamic = 'force-dynamic';

type Params = Record<string, string | string[] | undefined>;

export default async function PaginaContactos({ searchParams }: { searchParams: Promise<Params> }) {
  const params = await searchParams;
  const ctx = await exigirContexto();
  const filtro = filtroDesdeParams(params);
  const pagina = Math.max(1, Number(params.pagina) || 1);
  const listaId = typeof params.lista === 'string' ? params.lista : null;

  const [{ defs, contactos, total }, opciones] = await Promise.all([listarContactos(ctx, filtro, pagina), opcionesFiltro(ctx)]);
  const lista = listaId ? opciones.listas.find((l) => l.id === listaId) ?? null : null;
  const activo = filtroActivo(filtro);
  const qs = filtroAParams(filtro);
  const responsable = opciones.responsables.find((r) => r.id === filtro.responsableId)?.nombre;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const enlacePagina = (n: number) => {
    const p = new URLSearchParams(qs);
    if (listaId) p.set('lista', listaId);
    if (n > 1) p.set('pagina', String(n));
    return `/contactos?${p}`;
  };
  // En la tabla, los dos primeros campos personalizados que no sean texto largo.
  const columnas = defs.filter((d) => d.tipo !== 'TEXTO_LARGO').slice(0, 2);
  const editable = lista && (lista.mia || puede(ctx, 'CONFIGURAR'));

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>{lista ? lista.nombre : 'Contactos'}</h1>
          <p className="subtitulo">
            {total} contacto{total === 1 ? '' : 's'}
            {activo && ` · ${describirFiltro(filtro, responsable)}`}
          </p>
        </div>
        <div className="fila-acciones">
          {puede(ctx, 'ELIMINAR') && (
            <Link href="/contactos/duplicados" className="boton secundario">
              Duplicados
            </Link>
          )}
          {puede(ctx, 'EXPORTAR') && (
            <a href={`/api/contactos/exportar?${qs}`} className="boton secundario" download>
              Exportar
            </a>
          )}
          {puede(ctx, 'IMPORTAR') && (
            <Link href="/contactos/importar" className="boton secundario">
              Importar
            </Link>
          )}
          <Link href="/contactos/nuevo" className="boton">
            Nuevo contacto
          </Link>
        </div>
      </div>

      <nav className="pestanas-listas" aria-label="Listas guardadas">
        <Link href="/contactos" className={!listaId && !activo ? 'activa' : undefined}>
          Todos
        </Link>
        {opciones.listas.map((l) => (
          <Link key={l.id} href={`/contactos?lista=${l.id}&${filtroAParams(l.filtro)}`} className={l.id === listaId ? 'activa' : undefined}>
            {l.nombre}
            {!l.compartida && <span className="tenue"> (solo tú)</span>}
          </Link>
        ))}
      </nav>

      <details className="filtros" open={activo}>
        <summary>Filtrar{activo ? ' (activo)' : ''}</summary>
        <form className="rejilla-filtros" role="search">
          {listaId && <input type="hidden" name="lista" value={listaId} />}
          <div className="campo ancho-2">
            <label htmlFor="f-q">Buscar</label>
            <input id="f-q" name="q" defaultValue={filtro.q} placeholder="Nombre, correo, teléfono o etiqueta" />
          </div>
          <div className="campo">
            <label htmlFor="f-origen">Origen</label>
            <select id="f-origen" name="origen" defaultValue={filtro.origen ?? ''}>
              <option value="">Cualquiera</option>
              {opciones.origenes.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="f-resp">Responsable</label>
            <select id="f-resp" name="responsableId" defaultValue={filtro.responsableId ?? ''}>
              <option value="">Cualquiera</option>
              {opciones.responsables.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
              {ctx.rol.alcance === 'TODO' && <option value="NINGUNO">Sin responsable</option>}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="f-desde">Creados desde</label>
            <input id="f-desde" name="creadoDesde" type="date" defaultValue={filtro.creadoDesde ?? ''} />
          </div>
          <div className="campo">
            <label htmlFor="f-hasta">Hasta</label>
            <input id="f-hasta" name="creadoHasta" type="date" defaultValue={filtro.creadoHasta ?? ''} />
          </div>
          <div className="campo">
            <label htmlFor="f-tiene">Datos</label>
            <select id="f-tiene" name="tiene" defaultValue={filtro.tiene ?? ''}>
              <option value="">Cualquiera</option>
              <option value="CORREO">Con correo</option>
              <option value="TELEFONO">Con teléfono</option>
              <option value="NADA">Sin correo ni teléfono</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="f-op">Oportunidades</label>
            <select id="f-op" name="oportunidad" defaultValue={filtro.oportunidad ?? ''}>
              <option value="">Cualquiera</option>
              <option value="ABIERTA">Con una abierta</option>
              <option value="GANADA">Ya compraron</option>
              <option value="NINGUNA">Sin oportunidades</option>
            </select>
          </div>
          {opciones.etiquetas.length > 0 && (
            <div className="campo ancho-total">
              <span className="etiqueta-grupo">Con estas etiquetas (todas)</span>
              <div className="opciones-marca">
                {opciones.etiquetas.map((e) => (
                  <label key={e} className="casilla-texto">
                    <input type="checkbox" name="etiquetas" value={e} defaultChecked={filtro.etiquetas.includes(e)} /> {e}
                  </label>
                ))}
              </div>
            </div>
          )}
          <div className="fila-acciones ancho-total">
            <button type="submit">Aplicar filtros</button>
            {activo && (
              <Link href={listaId ? `/contactos?lista=${listaId}` : '/contactos'} className="boton secundario">
                Quitar filtros
              </Link>
            )}
          </div>
        </form>

        {activo && (
          <div className="guardar-lista">
            {editable && (
              <Formulario accion={guardarListaAccion.bind(null, lista.id)} boton="Guardar cambios en la lista" className="formulario lista-en-linea">
                <input type="hidden" name="filtro" value={JSON.stringify(filtro)} />
                <input type="hidden" name="nombre" value={lista.nombre} />
                <input type="hidden" name="compartida" value={lista.compartida ? 'si' : 'no'} />
              </Formulario>
            )}
            <Formulario accion={guardarListaAccion.bind(null, null)} boton="Guardar como lista nueva" className="formulario lista-en-linea">
              <input type="hidden" name="filtro" value={JSON.stringify(filtro)} />
              <input name="nombre" placeholder="Nombre de la lista" aria-label="Nombre de la lista" required maxLength={80} />
              <label className="casilla-texto">
                <input type="checkbox" name="compartida" value="si" defaultChecked /> Para todo el equipo
              </label>
            </Formulario>
          </div>
        )}
        {editable && (
          <form action={eliminarListaAccion.bind(null, lista.id)} className="guardar-lista">
            <button type="submit" className="secundario peligro-texto">Eliminar la lista «{lista.nombre}»</button>
          </form>
        )}
      </details>

      <div className="panel">
        {contactos.length === 0 ? (
          <p className="vacio">
            {activo ? 'Nada coincide con el filtro.' : <>Todavía no hay contactos. <Link href="/contactos/nuevo">Crea el primero</Link> o importa un archivo.</>}
          </p>
        ) : (
          <>
            <BarraLote
              accion={lote}
              filtro={JSON.stringify(filtro)}
              total={total}
              responsables={opciones.responsables}
              puedeEliminar={puede(ctx, 'ELIMINAR')}
            />
            <div className="tabla-desplazable">
              <table>
                <thead>
                  <tr>
                    <th aria-label="Marcar" />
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
                      <td className="celda-marca">
                        <input type="checkbox" form="lote" name="ids" value={c.id} aria-label={`Marcar a ${c.nombre}`} />
                      </td>
                      <td>
                        <Link href={`/contactos/${c.id}`}>
                          <strong>{c.nombre}</strong>
                        </Link>
                        {(c.origen || c.etiquetas.length > 0) && (
                          <div className="tenue">{[c.origen, ...c.etiquetas].filter(Boolean).join(' · ')}</div>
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
            {paginas > 1 && (
              <nav className="paginacion" aria-label="Páginas">
                {pagina > 1 && <Link href={enlacePagina(pagina - 1)}>← Anterior</Link>}
                <span className="tenue">
                  Página {pagina} de {paginas}
                </span>
                {pagina < paginas && <Link href={enlacePagina(pagina + 1)}>Siguiente →</Link>}
              </nav>
            )}
          </>
        )}
      </div>
    </>
  );
}
