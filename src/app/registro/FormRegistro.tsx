'use client';
import { useActionState } from 'react';
import { registrar, type EstadoRegistro } from './acciones.ts';
import { CAMPO_TRAMPA } from '@/captura/reglas.ts';

const INICIAL: EstadoRegistro = {};

export function FormRegistro({
  ficha,
  planes,
  plan,
  industrias,
}: {
  ficha: string;
  planes: { codigo: string; nombre: string; precio: string }[];
  plan: string;
  industrias: { industria: string; nombre: string }[];
}) {
  const [estado, accion, enviando] = useActionState(registrar, INICIAL);

  return (
    <form action={accion} className="formulario">
      {estado.error && (
        <p className="error" role="alert">
          {estado.error}
        </p>
      )}
      <input type="hidden" name="ficha" value={ficha} />
      <div className="trampa" aria-hidden="true">
        <label htmlFor={CAMPO_TRAMPA}>No llenar</label>
        <input id={CAMPO_TRAMPA} name={CAMPO_TRAMPA} tabIndex={-1} autoComplete="off" />
      </div>

      <div className="campo">
        <label htmlFor="empresa">Nombre de tu empresa</label>
        <input id="empresa" name="empresa" required maxLength={80} autoComplete="organization" autoFocus />
      </div>
      <div className="campo">
        <label htmlFor="industria">¿A qué se dedica?</label>
        <select id="industria" name="industria" defaultValue={industrias[0]?.industria}>
          {industrias.map((i) => (
            <option key={i.industria} value={i.industria}>
              {i.nombre}
            </option>
          ))}
        </select>
        <small className="ayuda">olú arranca con campos, etapas y roles pensados para ese negocio. Todo se puede cambiar.</small>
      </div>
      <div className="campo">
        <label htmlFor="nombre">Tu nombre</label>
        <input id="nombre" name="nombre" required maxLength={120} autoComplete="name" />
      </div>
      <div className="campo">
        <label htmlFor="email">Tu correo</label>
        <input id="email" name="email" type="email" required maxLength={200} autoComplete="email" />
      </div>
      <div className="campo">
        <label htmlFor="password">Contraseña</label>
        <input id="password" name="password" type="password" required minLength={8} autoComplete="new-password" />
      </div>
      <div className="campo">
        <label htmlFor="plan">Plan</label>
        <select id="plan" name="plan" defaultValue={plan}>
          {planes.map((p) => (
            <option key={p.codigo} value={p.codigo}>
              {p.nombre} · {p.precio} por usuario al mes
            </option>
          ))}
        </select>
        <small className="ayuda">14 días gratis, sin tarjeta. Al final eliges si sigues.</small>
      </div>

      <button type="submit" disabled={enviando}>
        {enviando ? 'Creando tu cuenta…' : 'Empezar la prueba gratis'}
      </button>
    </form>
  );
}
