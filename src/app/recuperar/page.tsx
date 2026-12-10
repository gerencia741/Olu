'use client';
import Link from 'next/link';
import { useActionState } from 'react';
import { pedir, type EstadoAcceso } from './acciones.ts';
import { Logotipo } from '@/componentes/Logo.tsx';

const INICIAL: EstadoAcceso = {};

export default function PaginaRecuperar() {
  const [estado, accion, enviando] = useActionState(pedir, INICIAL);
  return (
    <main className="acceso">
      <div className="caja">
        <div className="logo-acceso">
          <Logotipo alto={52} tono="oscuro" />
        </div>
        <p className="lema">Recupera tu contraseña</p>
        {estado.ok ? (
          <p className="aviso" role="status">
            {estado.ok}
          </p>
        ) : (
          <form action={accion} className="formulario">
            {estado.error && (
              <p className="error" role="alert">
                {estado.error}
              </p>
            )}
            <div className="campo">
              <label htmlFor="email">Tu correo</label>
              <input id="email" name="email" type="email" autoComplete="email" required autoFocus />
            </div>
            <button type="submit" disabled={enviando}>
              {enviando ? 'Enviando…' : 'Enviarme un enlace'}
            </button>
          </form>
        )}
        <p className="pie-acceso">
          <Link href="/login">Volver a entrar</Link>
        </p>
      </div>
    </main>
  );
}
