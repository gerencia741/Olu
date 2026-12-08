'use client';
import { useActionState, useState } from 'react';
import { crearUsuario, type EstadoUsuario } from './acciones.ts';

const INICIAL: EstadoUsuario = {};

export interface CoachOpcion {
  id: string;
  nombre: string;
}

export function FormularioUsuario({ coaches }: { coaches: CoachOpcion[] }) {
  const [estado, accion, enviando] = useActionState(crearUsuario, INICIAL);
  const [rol, setRol] = useState('ASESOR');

  return (
    <form action={accion} className="formulario">
      {estado.error && <p className="error">{estado.error}</p>}
      {estado.ok && <p className="aviso">{estado.ok}</p>}

      <div className="pareja">
        <div className="campo">
          <label htmlFor="nombre">Nombre</label>
          <input id="nombre" name="nombre" required />
        </div>
        <div className="campo">
          <label htmlFor="emailNuevo">Correo</label>
          <input id="emailNuevo" name="email" type="email" required />
        </div>
      </div>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="rol">Rol</label>
          <select id="rol" name="rol" value={rol} onChange={(e) => setRol(e.target.value)}>
            <option value="ASESOR">Asesor</option>
            <option value="COACH">Coach</option>
            <option value="ADMIN">Administrador</option>
          </select>
          <span className="ayuda">
            Solo el administrador ve comisiones y cartera.
          </span>
        </div>

        <div className="campo">
          <label htmlFor="coachId">Coach</label>
          <select id="coachId" name="coachId" disabled={rol !== 'ASESOR'}>
            <option value="">Sin coach</option>
            {coaches.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
          {rol !== 'ASESOR' && <span className="ayuda">Solo aplica a asesores.</span>}
        </div>
      </div>

      <div className="campo">
        <label htmlFor="passwordNuevo">Contraseña inicial</label>
        <input id="passwordNuevo" name="password" type="text" minLength={8} required />
        <span className="ayuda">Entrégasela en persona y pídele que la cambie al entrar.</span>
      </div>

      <div>
        <button type="submit" disabled={enviando}>
          {enviando ? 'Creando…' : 'Crear usuario'}
        </button>
      </div>
    </form>
  );
}
