'use client';
import { useActionState } from 'react';
import type { EstadoPublico } from './acciones.ts';

type Accion = (p: EstadoPublico, datos: FormData) => Promise<EstadoPublico>;

/** Un botón que inicia el pago (lleva a Stripe o PayPhone). */
export function BotonPagar({ accion, texto, className }: { accion: Accion; texto: string; className?: string }) {
  const [estado, enviar, pendiente] = useActionState(accion, {});
  return (
    <form action={enviar}>
      <button type="submit" className={className} disabled={pendiente} style={{ width: '100%' }}>
        {pendiente ? 'Abriendo…' : texto}
      </button>
      {estado.error && <p className="error">{estado.error}</p>}
    </form>
  );
}

export function Responder({ aceptar, rechazar }: { aceptar: Accion; rechazar: Accion }) {
  const [ea, enviarA, pa] = useActionState(aceptar, {});
  const [er, enviarR, pr] = useActionState(rechazar, {});
  return (
    <form>
      <div className="campo">
        <label htmlFor="comentario">Comentario (opcional)</label>
        <textarea id="comentario" name="comentario" rows={2} maxLength={1000} />
      </div>
      <div className="fila-acciones">
        <button type="submit" formAction={enviarA} disabled={pa || pr}>
          Acepto la cotización
        </button>
        <button type="submit" className="secundario" formAction={enviarR} disabled={pa || pr}>
          No, gracias
        </button>
      </div>
      {(ea.error || er.error) && <p className="error">{ea.error || er.error}</p>}
    </form>
  );
}
