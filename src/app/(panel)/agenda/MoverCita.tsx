'use client';
import { Formulario } from '@/componentes/Formulario.tsx';
import { mover } from './acciones.ts';

export function MoverCita({ id, actual }: { id: string; actual: string }) {
  return (
    <details className="mover-cita">
      <summary>Mover</summary>
      <Formulario accion={mover.bind(null, id)} boton="Mover" className="formulario compacto">
        <label htmlFor={`mover-${id}`} className="oculto">
          Nuevo día y hora
        </label>
        <input id={`mover-${id}`} name="inicio" type="datetime-local" defaultValue={actual} required />
      </Formulario>
    </details>
  );
}
