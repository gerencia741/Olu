'use client';
import { useActionState, useEffect, startTransition } from 'react';
import type { FormularioPublico as Datos } from '@/lib/datos/captura.ts';
import { CAMPO_TRAMPA } from '@/captura/reglas.ts';
import { enviarPublico } from '@/app/f/acciones.ts';

/** El formulario que llena un cliente. Sirve suelto (/f/...), dentro de una página o incrustado en otro sitio. */
export function FormularioPublico({ f, ficha, paginaId = null }: { f: Datos; ficha: string; paginaId?: string | null }) {
  const [estado, enviar, pendiente] = useActionState(enviarPublico.bind(null, f.empresaSlug, f.slug, paginaId), {});

  useEffect(() => {
    if (!estado.ok || !estado.redirigir) return;
    // Incrustado en otro sitio, se lleva a la ventana de arriba.
    try {
      (window.top ?? window).location.href = estado.redirigir;
    } catch {
      window.location.href = estado.redirigir;
    }
  }, [estado]);

  if (estado.ok) {
    return (
      <div className="gracias" role="status">
        <p>{estado.ok}</p>
      </div>
    );
  }

  return (
    <form
      className="formulario-publico"
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        startTransition(() => enviar(datos));
      }}
    >
      {f.titulo && <h2>{f.titulo}</h2>}
      {f.descripcion && <p className="intro">{f.descripcion}</p>}
      {estado.error && (
        <p className="error" role="alert">
          {estado.error}
        </p>
      )}
      <input type="hidden" name="ficha" value={ficha} />
      {/* Trampa para robots: una persona no la ve ni la llena. */}
      <div className="trampa" aria-hidden="true">
        <label htmlFor={`${f.id}-${CAMPO_TRAMPA}`}>No llenar</label>
        <input id={`${f.id}-${CAMPO_TRAMPA}`} name={CAMPO_TRAMPA} tabIndex={-1} autoComplete="off" />
      </div>
      {f.campos.map((c) => {
        const id = `${f.id}-${c.clave}`;
        const etiqueta = (
          <label htmlFor={id}>
            {c.etiqueta}
            {c.obligatorio && <span aria-hidden> *</span>}
          </label>
        );
        const comunes = { id, name: c.clave, required: c.obligatorio };
        switch (c.control) {
          case 'textarea':
            return (
              <div key={c.clave} className="campo">
                {etiqueta}
                <textarea {...comunes} rows={4} maxLength={3000} />
              </div>
            );
          case 'select':
            return (
              <div key={c.clave} className="campo">
                {etiqueta}
                <select {...comunes} defaultValue="">
                  <option value="">Elige…</option>
                  {c.opciones.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </div>
            );
          case 'multiple':
            return (
              <fieldset key={c.clave} className="campo">
                <legend>
                  {c.etiqueta}
                  {c.obligatorio && <span aria-hidden> *</span>}
                </legend>
                {c.opciones.map((o) => (
                  <label key={o} className="casilla-texto">
                    <input type="checkbox" name={c.clave} value={o} /> {o}
                  </label>
                ))}
              </fieldset>
            );
          case 'checkbox':
            return (
              <label key={c.clave} className="casilla-texto campo">
                <input type="checkbox" id={id} name={c.clave} value="si" required={c.obligatorio} />
                {c.etiqueta}
              </label>
            );
          default:
            return (
              <div key={c.clave} className="campo">
                {etiqueta}
                <input
                  {...comunes}
                  type={c.control}
                  maxLength={c.control === 'number' || c.control === 'date' ? undefined : 500}
                  autoComplete={c.clave === 'nombres' ? 'given-name' : c.clave === 'apellidos' ? 'family-name' : c.clave === 'email' ? 'email' : c.clave === 'telefono' ? 'tel' : undefined}
                />
              </div>
            );
        }
      })}
      <button type="submit" disabled={pendiente}>
        {pendiente ? 'Enviando…' : f.boton}
      </button>
    </form>
  );
}
