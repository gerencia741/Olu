'use client';
import { useActionState } from 'react';
import { ingresar, type EstadoLogin } from './acciones.ts';
import Link from 'next/link';
import { Logotipo } from '@/componentes/Logo.tsx';

const INICIAL: EstadoLogin = {};

export default function PaginaLogin() {
  const [estado, accion, enviando] = useActionState(ingresar, INICIAL);

  return (
    <main className="acceso">
      <div className="caja">
        <div className="logo-acceso">
          <Logotipo alto={52} tono="oscuro" />
        </div>
        <p className="lema">Contactos, oportunidades y ventas</p>

        <form action={accion} className="formulario">
          {estado.error && <p className="error">{estado.error}</p>}

          <div className="campo">
            <label htmlFor="email">Correo</label>
            <input id="email" name="email" type="email" autoComplete="email" required autoFocus />
          </div>

          <div className="campo">
            <label htmlFor="password">Contraseña</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required />
          </div>

          <button type="submit" disabled={enviando}>
            {enviando ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
        <p className="pie-acceso">
          <Link href="/recuperar">¿Olvidaste tu contraseña?</Link>
        </p>
        <p className="pie-acceso">
          ¿Tu empresa todavía no usa olú? <Link href="/precios">Pruébalo gratis</Link>
        </p>
      </div>
    </main>
  );
}
