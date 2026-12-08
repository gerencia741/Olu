import { exigirPermiso } from '@/lib/contexto.ts';
import { listarEmbudos } from '@/lib/datos/configuracion.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { crearEmbudo, eliminarEtapa, guardarEtapa, moverEtapa } from '../acciones.ts';

export const dynamic = 'force-dynamic';

const TIPOS = { ABIERTA: 'En curso', GANADA: 'Cierre ganado', PERDIDA: 'Cierre perdido' };

function CamposEtapa({ e, embudoId }: { e?: { id: string; nombre: string; probabilidad: number; tipo: string }; embudoId: string }) {
  const p = e ? `etapa-${e.id}` : `etapa-nueva-${embudoId}`;
  return (
    <div className="pareja tres">
      <div className="campo">
        <label htmlFor={`${p}-nombre`}>Nombre *</label>
        <input id={`${p}-nombre`} name="nombre" required defaultValue={e?.nombre} />
      </div>
      <div className="campo">
        <label htmlFor={`${p}-probabilidad`}>Probabilidad %</label>
        <input id={`${p}-probabilidad`} name="probabilidad" type="number" min="0" max="100" defaultValue={e?.probabilidad ?? 50} />
      </div>
      <div className="campo">
        <label htmlFor={`${p}-tipo`}>Tipo</label>
        <select id={`${p}-tipo`} name="tipo" defaultValue={e?.tipo ?? 'ABIERTA'}>
          {Object.entries(TIPOS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export default async function ConfigEmbudos() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const embudos = await listarEmbudos(ctx);

  return (
    <>
      {embudos.map((em) => (
        <section key={em.id}>
          <h2>{em.nombre}</h2>
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Etapa</th>
                  <th className="num">Probabilidad</th>
                  <th>Tipo</th>
                  <th className="num">Oportunidades</th>
                  <th aria-label="Acciones" />
                </tr>
              </thead>
              <tbody>
                {em.etapas.map((et, i) => (
                  <tr key={et.id}>
                    <td>
                      <details>
                        <summary>{et.nombre}</summary>
                        <div style={{ padding: '12px 0' }}>
                          <Formulario accion={guardarEtapa.bind(null, em.id, et.id)}>
                            <CamposEtapa e={et} embudoId={em.id} />
                          </Formulario>
                        </div>
                      </details>
                    </td>
                    <td className="num">{et.probabilidad}%</td>
                    <td>
                      <span className={`etiqueta ${et.tipo}`}>{TIPOS[et.tipo as keyof typeof TIPOS]}</span>
                    </td>
                    <td className="num">{et.oportunidades}</td>
                    <td className="acciones-fila">
                      <form action={moverEtapa.bind(null, et.id, -1)}>
                        <button className="secundario mini" disabled={i === 0} aria-label="Subir">↑</button>
                      </form>
                      <form action={moverEtapa.bind(null, et.id, 1)}>
                        <button className="secundario mini" disabled={i === em.etapas.length - 1} aria-label="Bajar">↓</button>
                      </form>
                      <Formulario accion={eliminarEtapa.bind(null, et.id)} boton="Borrar" className="en-linea">
                        {null}
                      </Formulario>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <details className="agregar">
            <summary>Agregar etapa a {em.nombre}</summary>
            <Formulario accion={guardarEtapa.bind(null, em.id, null)} boton="Agregar etapa" limpiarAlGuardar>
              <CamposEtapa embudoId={em.id} />
            </Formulario>
          </details>
        </section>
      ))}

      <h2>Nuevo embudo</h2>
      <p className="ayuda">Por ejemplo uno para postventa, renovaciones o reclutamiento de asesores.</p>
      <Formulario accion={crearEmbudo} boton="Crear embudo" limpiarAlGuardar>
        <div className="campo">
          <label htmlFor="embudo-nuevo-nombre">Nombre *</label>
          <input id="embudo-nuevo-nombre" name="nombre" required />
        </div>
      </Formulario>
    </>
  );
}
