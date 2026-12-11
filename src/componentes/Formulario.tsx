'use client';
import { useActionState, useRef, startTransition } from 'react';

export interface Estado {
  error?: string;
  ok?: string;
}

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

/**
 * Formulario con mensajes de error y exito. Envia con startTransition en vez
 * de action={} para que React no vacie los campos si la validacion falla.
 */
export function Formulario({
  accion,
  children,
  boton = 'Guardar',
  className = 'formulario',
  limpiarAlGuardar = false,
  confirmar,
}: {
  accion: Accion;
  children?: React.ReactNode;
  boton?: string;
  className?: string;
  limpiarAlGuardar?: boolean;
  /** Pregunta antes de enviar (para lo que no se puede deshacer). */
  confirmar?: string;
}) {
  const [estado, enviar, pendiente] = useActionState(async (previo: Estado, datos: FormData) => {
    const r = await accion(previo, datos);
    if (r.ok && limpiarAlGuardar) ref.current?.reset();
    return r;
  }, {});
  const ref = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={ref}
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        if (confirmar && !confirm(confirmar)) return;
        const datos = new FormData(e.currentTarget);
        startTransition(() => enviar(datos));
      }}
    >
      {estado.error && <p className="error">{estado.error}</p>}
      {estado.ok && <p className="aviso">{estado.ok}</p>}
      {children}
      <div className="fila-acciones">
        <button type="submit" disabled={pendiente}>
          {pendiente ? 'Guardando…' : boton}
        </button>
      </div>
    </form>
  );
}
