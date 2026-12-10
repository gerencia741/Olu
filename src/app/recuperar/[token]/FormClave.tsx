'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { cambiar, type EstadoAcceso } from '../acciones.ts';

const INICIAL: EstadoAcceso = {};

export function FormClave({ token, email }: { token: string; email: string }) {
  const [estado, accion, enviando] = useActionState(cambiar.bind(null, token), INICIAL);
  if (estado.ok) {
    return (
      <>
        <p className="aviso" role="status">
          {estado.ok}
        </p>
        <Link href="/login" className="boton ancho">
          Entrar
        </Link>
      </>
    );
  }
  return (
    <form action={accion} className="formulario">
      {estado.error && (
        <p className="error" role="alert">
          {estado.error}
        </p>
      )}
      {/* Para que el gestor de contraseñas guarde la nueva con el correo correcto. */}
      <input type="email" name="usuario" autoComplete="username" value={email} readOnly hidden />
      <div className="campo">
        <label htmlFor="password">Contraseña nueva</label>
        <input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="repetida">Repítela</label>
        <input id="repetida" name="repetida" type="password" autoComplete="new-password" minLength={8} required />
      </div>
      <button type="submit" disabled={enviando}>
        {enviando ? 'Guardando…' : 'Guardar contraseña'}
      </button>
    </form>
  );
}
