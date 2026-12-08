import { exigirPermiso } from '@/lib/contexto.ts';
import { listarUsuarios } from '@/lib/datos/configuracion.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { actualizarMiembro, invitarUsuario } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function ConfigUsuarios() {
  const ctx = await exigirPermiso('USUARIOS');
  const { miembros, roles } = await listarUsuarios(ctx);

  const selectRol = (p: string, actual?: string) => (
    <select id={`${p}-rolId`} name="rolId" defaultValue={actual ?? roles[roles.length - 1]?.id}>
      {roles.map((r) => (
        <option key={r.id} value={r.id}>
          {r.nombre}
        </option>
      ))}
    </select>
  );
  const selectSupervisor = (p: string, yo?: string, actual?: string | null) => (
    <select id={`${p}-supervisorId`} name="supervisorId" defaultValue={actual ?? ''}>
      <option value="">Nadie</option>
      {miembros
        .filter((m) => m.id !== yo && m.activo)
        .map((m) => (
          <option key={m.id} value={m.id}>
            {m.nombre}
          </option>
        ))}
    </select>
  );

  return (
    <>
      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Persona</th>
              <th>Rol</th>
              <th>Supervisor</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {miembros.map((m) => (
              <tr key={m.id} className={m.activo ? undefined : 'inactivo'}>
                <td>
                  <details>
                    <summary>
                      <strong>{m.nombre}</strong>
                      {m.soyYo && <span className="tenue"> (tú)</span>}
                    </summary>
                    <div style={{ padding: '12px 0' }}>
                      <Formulario accion={actualizarMiembro.bind(null, m.id)}>
                        <div className="pareja tres">
                          <div className="campo">
                            <label htmlFor={`m-${m.id}-rolId`}>Rol</label>
                            {selectRol(`m-${m.id}`, m.rolId)}
                          </div>
                          <div className="campo">
                            <label htmlFor={`m-${m.id}-supervisorId`}>Supervisor</label>
                            {selectSupervisor(`m-${m.id}`, m.id, m.supervisorId)}
                          </div>
                          <div className="campo">
                            <label htmlFor={`m-${m.id}-activo`}>Acceso</label>
                            <select id={`m-${m.id}-activo`} name="activo" defaultValue={m.activo ? 'si' : 'no'}>
                              <option value="si">Activo</option>
                              <option value="no">Desactivado</option>
                            </select>
                          </div>
                        </div>
                      </Formulario>
                    </div>
                  </details>
                  <div className="tenue">{m.email}</div>
                </td>
                <td>{m.rol}</td>
                <td>{m.supervisor ?? '—'}</td>
                <td>{m.activo ? 'Activo' : 'Desactivado'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Agregar persona</h2>
      <Formulario accion={invitarUsuario} boton="Agregar" limpiarAlGuardar>
        <div className="pareja">
          <div className="campo">
            <label htmlFor={`nuevo-nombre`}>Nombre completo *</label>
            <input id={`nuevo-nombre`} name="nombre" required />
          </div>
          <div className="campo">
            <label htmlFor={`nuevo-email`}>Correo *</label>
            <input id={`nuevo-email`} name="email" type="email" required />
          </div>
        </div>
        <div className="pareja tres">
          <div className="campo">
            <label htmlFor="nuevo-rolId">Rol</label>
            {selectRol("nuevo")}
          </div>
          <div className="campo">
            <label htmlFor="nuevo-supervisorId">Supervisor</label>
            {selectSupervisor("nuevo")}
          </div>
          <div className="campo">
            <label htmlFor={`nuevo-password`}>Clave inicial</label>
            <input id={`nuevo-password`} name="password" type="text" autoComplete="off" minLength={8} />
            <span className="ayuda">Mínimo 8 caracteres. No hace falta si ya tiene cuenta en otra empresa.</span>
          </div>
        </div>
      </Formulario>
    </>
  );
}
