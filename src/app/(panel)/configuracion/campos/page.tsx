import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarCampos } from '@/lib/datos/configuracion.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { ENTIDADES, TIPOS_CAMPO, esEntidad, type DefCampo } from '@/nucleo/campos.ts';
import { eliminarCampo, guardarCampo, moverCampo } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function ConfigCampos({ searchParams }: { searchParams: Promise<{ entidad?: string }> }) {
  const { entidad: e = 'CONTACTO' } = await searchParams;
  const entidad = esEntidad(e) ? e : 'CONTACTO';
  const ctx = await exigirPermiso('CONFIGURAR');
  const campos = await listarCampos(ctx, entidad);

  return (
    <>
      <nav className="segmentos">
        {Object.entries(ENTIDADES).map(([clave, texto]) => (
          <Link key={clave} href={`/configuracion/campos?entidad=${clave}`} className={clave === entidad ? 'activo' : undefined}>
            {texto}
          </Link>
        ))}
      </nav>

      <div className="panel">
        {campos.length === 0 ? (
          <p className="vacio">Sin campos adicionales para {ENTIDADES[entidad].toLowerCase()}.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Campo</th>
                <th>Tipo</th>
                <th>Reglas</th>
                <th aria-label="Acciones" />
              </tr>
            </thead>
            <tbody>
              {campos.map((c, i) => (
                <tr key={c.id}>
                  <td>
                    <details>
                      <summary>
                        <strong>{c.etiqueta}</strong>
                      </summary>
                      <div style={{ padding: '12px 0' }}>
                        <Formulario accion={guardarCampo.bind(null, entidad, c.id)}>
                          <CamposDeDefinicion c={c} />
                        </Formulario>
                      </div>
                    </details>
                  </td>
                  <td>
                    {TIPOS_CAMPO[c.tipo]}
                    {c.opciones.length > 0 && <div className="tenue">{c.opciones.join(', ')}</div>}
                  </td>
                  <td>
                    {c.obligatorio && <span className="etiqueta">Obligatorio</span>}{' '}
                    {c.sensible && <span className="etiqueta sensible">Confidencial</span>}
                  </td>
                  <td className="acciones-fila">
                    <form action={moverCampo.bind(null, c.id, -1)}>
                      <button className="secundario mini" disabled={i === 0} aria-label="Subir">↑</button>
                    </form>
                    <form action={moverCampo.bind(null, c.id, 1)}>
                      <button className="secundario mini" disabled={i === campos.length - 1} aria-label="Bajar">↓</button>
                    </form>
                    <form action={eliminarCampo.bind(null, c.id)}>
                      <button className="peligro mini">Quitar</button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <p className="ayuda" style={{ marginTop: 8 }}>
        Quitar un campo lo saca de los formularios; los datos que ya tenía se conservan en cada registro.
      </p>

      <h2>Agregar un campo a {ENTIDADES[entidad].toLowerCase()}</h2>
      <Formulario accion={guardarCampo.bind(null, entidad, null)} boton="Agregar campo" limpiarAlGuardar>
        <CamposDeDefinicion />
      </Formulario>
    </>
  );
}

function CamposDeDefinicion({ c }: { c?: DefCampo & { id: string } }) {
  const p = `campo-${c?.id ?? "nuevo"}`;
  return (
    <>
      <div className="pareja">
        <div className="campo">
          <label htmlFor={`${p}-etiqueta`}>Nombre del campo *</label>
          <input id={`${p}-etiqueta`} name="etiqueta" required defaultValue={c?.etiqueta} placeholder="Ej.: Año del modelo" />
        </div>
        <div className="campo">
          <label htmlFor={`${p}-tipo`}>Tipo</label>
          <select id={`${p}-tipo`} name="tipo" defaultValue={c?.tipo ?? 'TEXTO'}>
            {Object.entries(TIPOS_CAMPO).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="campo">
        <label htmlFor={`${p}-opciones`}>Opciones (solo para listas)</label>
        <input id={`${p}-opciones`} name="opciones" defaultValue={c?.opciones.join(', ')} placeholder="Separadas por coma: Nuevo, Usado" />
      </div>
      <div className="campo">
        <label htmlFor={`${p}-ayuda`}>Texto de ayuda</label>
        <input id={`${p}-ayuda`} name="ayuda" defaultValue={c?.ayuda ?? ''} />
      </div>
      <div className="fila-acciones">
        <label className="opcion">
          <input type="checkbox" name="obligatorio" value="si" defaultChecked={c?.obligatorio} /> Obligatorio
        </label>
        <label className="opcion">
          <input type="checkbox" name="sensible" value="si" defaultChecked={c?.sensible} /> Confidencial: solo roles con
          “Ver sensibles”
        </label>
      </div>
    </>
  );
}
