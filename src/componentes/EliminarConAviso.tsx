'use client';
import { useActionState, startTransition } from 'react';
import type { Estado } from './Formulario.tsx';

/** Botón que pide confirmación, llama a la acción y muestra el error si no se pudo. */
export function EliminarConAviso({ accion, pregunta, texto = 'Eliminar' }: { accion: (p: Estado, d: FormData) => Promise<Estado>; pregunta: string; texto?: string }) {
  const [estado, enviar, pendiente] = useActionState(accion, {});
  return (
    <form
      className="en-linea"
      onSubmit={(e) => {
        e.preventDefault();
        if (!confirm(pregunta)) return;
        const d = new FormData(e.currentTarget);
        startTransition(() => enviar(d));
      }}
    >
      {estado.error && <p className="error">{estado.error}</p>}
      <div className="fila-acciones">
        <button type="submit" className="secundario" disabled={pendiente}>
          {pendiente ? 'Eliminando…' : texto}
        </button>
      </div>
    </form>
  );
}
