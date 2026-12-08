'use client';
import { useActionState } from 'react';
import { cambiarMiClave, type EstadoUsuario } from '../usuarios/acciones.ts';

const INICIAL: EstadoUsuario = {};

export default function PaginaPerfil() {
  const [estado, accion, enviando] = useActionState(cambiarMiClave, INICIAL);

  return (
    <>
      <h1>Mi cuenta</h1>
      <p className="subtitulo">Cambia tu contraseña. Si es la que te dieron al crear el usuario, cámbiala ahora.</p>

      <form action={accion} className="formulario" style={{ maxWidth: 420 }}>
        {estado.error && <p className="error">{estado.error}</p>}
        {estado.ok && <p className="aviso">{estado.ok}</p>}

        <div className="campo">
          <label htmlFor="actual">Contraseña actual</label>
          <input id="actual" name="actual" type="password" autoComplete="current-password" required />
        </div>

        <div className="campo">
          <label htmlFor="nueva">Contraseña nueva</label>
          <input
            id="nueva"
            name="nueva"
            type="password"
            autoComplete="new-password"
            minLength={8}
            required
          />
          <span className="ayuda">Mínimo 8 caracteres.</span>
        </div>

        <div>
          <button type="submit" disabled={enviando}>
            {enviando ? 'Guardando…' : 'Cambiar contraseña'}
          </button>
        </div>
      </form>
    </>
  );
}
