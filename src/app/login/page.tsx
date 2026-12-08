'use client';
import { useActionState } from 'react';
import { ingresar, type EstadoLogin } from './acciones.ts';

const INICIAL: EstadoLogin = {};

export default function PaginaLogin() {
  const [estado, accion, enviando] = useActionState(ingresar, INICIAL);

  return (
    <main className="acceso">
      <div className="caja">
        <div className="marca" style={{ padding: 0, marginBottom: 24 }}>
          Financial Freedom
          <small>Gestión de pólizas y cartera</small>
        </div>

        <form action={accion} className="formulario">
          {estado.error && <p className="error">{estado.error}</p>}

          <div className="campo">
            <label htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required autoFocus />
          </div>

          <div className="campo">
            <label htmlFor="password">Contraseña</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
            />
          </div>

          <button type="submit" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      </div>
    </main>
  );
}
