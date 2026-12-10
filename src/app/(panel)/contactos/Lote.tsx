'use client';
import { useActionState, useState, startTransition } from 'react';
import type { Estado } from '@/componentes/Formulario.tsx';

/**
 * Barra de acciones en lote. Las casillas de la tabla pertenecen a este
 * formulario por el atributo form="lote".
 */
export function BarraLote({
  accion,
  filtro,
  total,
  responsables,
  puedeEliminar,
}: {
  accion: (p: Estado, d: FormData) => Promise<Estado>;
  filtro: string;
  total: number;
  responsables: { id: string; nombre: string }[];
  puedeEliminar: boolean;
}) {
  const [estado, enviar, pendiente] = useActionState(accion, {});
  const [que, setQue] = useState('');
  const [marcados, setMarcados] = useState(0);
  const [todos, setTodos] = useState(false);

  const casillas = () => [...document.querySelectorAll<HTMLInputElement>('input[form="lote"][name="ids"]')];
  const contar = () => setMarcados(casillas().filter((c) => c.checked).length);

  return (
    <form
      id="lote"
      className="barra-lote"
      onChange={contar}
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        const cuantos = todos ? total : marcados;
        if (que === 'ELIMINAR' && !confirm(`¿Eliminar ${cuantos} contacto${cuantos === 1 ? '' : 's'}? No se puede deshacer.`)) return;
        startTransition(() => enviar(datos));
      }}
    >
      <input type="hidden" name="filtro" value={filtro} />
      <input type="hidden" name="todos" value={todos ? 'si' : 'no'} />
      <label className="casilla-texto">
        <input
          type="checkbox"
          aria-label="Marcar todos los de esta página"
          onChange={(e) => {
            for (const c of casillas()) c.checked = e.target.checked;
            if (!e.target.checked) setTodos(false);
            contar();
          }}
        />
        {todos ? `Los ${total} que cumplen el filtro` : marcados ? `${marcados} marcado${marcados === 1 ? '' : 's'}` : 'Marcar'}
      </label>
      {marcados > 0 && !todos && total > marcados && (
        <button type="button" className="enlace-boton" onClick={() => setTodos(true)}>
          Elegir los {total}
        </button>
      )}
      {(marcados > 0 || todos) && (
        <>
          <select name="accion" value={que} onChange={(e) => setQue(e.target.value)} aria-label="Acción">
            <option value="">Elige qué hacer…</option>
            <option value="ETIQUETAR">Agregar etiqueta</option>
            <option value="QUITAR_ETIQUETA">Quitar etiqueta</option>
            <option value="ASIGNAR">Cambiar responsable</option>
            {puedeEliminar && <option value="ELIMINAR">Eliminar</option>}
          </select>
          {(que === 'ETIQUETAR' || que === 'QUITAR_ETIQUETA') && <input name="etiqueta" placeholder="Etiqueta" aria-label="Etiqueta" />}
          {que === 'ASIGNAR' && (
            <select name="responsableId" aria-label="Nuevo responsable">
              {responsables.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
              <option value="NINGUNO">Sin responsable</option>
            </select>
          )}
          <button type="submit" disabled={!que || pendiente} className={que === 'ELIMINAR' ? 'peligro' : undefined}>
            {pendiente ? 'Aplicando…' : 'Aplicar'}
          </button>
        </>
      )}
      {estado.error && <span className="error-en-linea">{estado.error}</span>}
      {estado.ok && <span className="ok-en-linea">{estado.ok}</span>}
    </form>
  );
}
