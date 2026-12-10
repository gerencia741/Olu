import { exigirPermiso } from '@/lib/contexto.ts';
import { listarRoles } from '@/lib/datos/configuracion.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { ALCANCES, PERMISOS, permisosDisponibles, type Permiso } from '@/nucleo/permisos.ts';
import { guardarRol } from '../acciones.ts';

export const dynamic = 'force-dynamic';

function CamposRol({ r, disponibles }: { r?: { id: string; nombre: string; alcance: string; permisos: string[] }; disponibles: Permiso[] }) {
  const p = `rol-${r?.id ?? 'nuevo'}`;
  return (
    <>
      <div className="pareja">
        <div className="campo">
          <label htmlFor={`${p}-nombre`}>Nombre *</label>
          <input id={`${p}-nombre`} name="nombre" required defaultValue={r?.nombre} />
        </div>
        <div className="campo">
          <label htmlFor={`${p}-alcance`}>Qué contactos y oportunidades ve</label>
          <select id={`${p}-alcance`} name="alcance" defaultValue={r?.alcance ?? 'PROPIO'}>
            {Object.entries(ALCANCES).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>
      <fieldset className="lineas">
        <legend>Permisos</legend>
        {disponibles.map((k) => [k, PERMISOS[k]] as const).map(([k, v]) => (
          <label key={k} className="opcion bloque">
            <input type="checkbox" name="permisos" value={k} defaultChecked={r?.permisos.includes(k)} /> {v}
          </label>
        ))}
      </fieldset>
    </>
  );
}

export default async function ConfigRoles() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const roles = await listarRoles(ctx);
  const disponibles = permisosDisponibles(ctx.empresa.modulos);

  return (
    <>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Rol</th>
              <th>Ve</th>
              <th>Permisos</th>
              <th className="num">Personas</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((r) => (
              <tr key={r.id}>
                <td>
                  <details>
                    <summary>
                      <strong>{r.nombre}</strong>
                    </summary>
                    <div style={{ padding: '12px 0' }}>
                      <Formulario accion={guardarRol.bind(null, r.id)}>
                        <CamposRol r={r} disponibles={disponibles} />
                      </Formulario>
                    </div>
                  </details>
                </td>
                <td>{ALCANCES[r.alcance as keyof typeof ALCANCES] ?? r.alcance}</td>
                <td className="tenue">
                  {r.permisos.filter((p) => disponibles.includes(p as Permiso)).map((p) => PERMISOS[p as Permiso].split(':')[0]).join(' · ') || 'Ninguno'}
                </td>
                <td className="num">{r.personas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Nuevo rol</h2>
      <Formulario accion={guardarRol.bind(null, null)} boton="Crear rol" limpiarAlGuardar>
        <CamposRol disponibles={disponibles} />
      </Formulario>
    </>
  );
}
