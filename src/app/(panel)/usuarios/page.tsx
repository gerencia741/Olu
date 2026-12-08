import { exigirAdmin } from '@/lib/permisos.ts';
import { prisma } from '@/lib/prisma.ts';
import { alternarActivo } from './acciones.ts';
import { FormularioUsuario } from './formulario.tsx';

export const dynamic = 'force-dynamic';

const ETIQUETA_ROL: Record<string, string> = {
  ADMIN: 'Administrador',
  COACH: 'Coach',
  ASESOR: 'Asesor',
};

export default async function PaginaUsuarios() {
  const sesion = await exigirAdmin();

  const usuarios = await prisma.usuario.findMany({
    include: {
      coach: { select: { nombre: true } },
      _count: { select: { polizas: true } },
    },
    orderBy: [{ rol: 'asc' }, { nombre: 'asc' }],
  });

  const coaches = usuarios
    .filter((u) => u.rol === 'COACH' && u.activo)
    .map((u) => ({ id: u.id, nombre: u.nombre }));

  return (
    <>
      <h1>Usuarios</h1>
      <p className="subtitulo">Quién entra al sistema y qué alcance tiene.</p>

      <div className="panel">
        <table>
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Coach</th>
              <th className="num">Pólizas</th>
              <th>Estado</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {usuarios.map((u) => (
              <tr key={u.id}>
                <td>
                  <strong>{u.nombre}</strong>
                  {u.id === sesion.id && (
                    <span style={{ color: 'var(--texto-suave)', fontSize: 12 }}> · tú</span>
                  )}
                </td>
                <td>{u.email}</td>
                <td>{ETIQUETA_ROL[u.rol] ?? u.rol}</td>
                <td>{u.coach?.nombre ?? '—'}</td>
                <td className="num">{u._count.polizas}</td>
                <td>
                  <span className={`etiqueta ${u.activo ? 'VIGENTE' : 'ANULADA'}`}>
                    {u.activo ? 'Activo' : 'Inactivo'}
                  </span>
                </td>
                <td className="num">
                  {u.id !== sesion.id && (
                    <form action={alternarActivo}>
                      <input type="hidden" name="usuarioId" value={u.id} />
                      <button
                        type="submit"
                        className={u.activo ? 'peligro' : 'secundario'}
                        style={{ padding: '4px 10px', fontSize: 13 }}
                      >
                        {u.activo ? 'Desactivar' : 'Activar'}
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Crear usuario</h2>
      <FormularioUsuario coaches={coaches} />
    </>
  );
}
