'use client';
import { useState } from 'react';
import { Formulario } from '@/componentes/Formulario.tsx';
import { crear } from './acciones.ts';

const TIPOS = [
  { valor: 'NOTA', texto: 'Nota' },
  { valor: 'TAREA', texto: 'Tarea' },
  { valor: 'LLAMADA', texto: 'Llamada' },
  { valor: 'REUNION', texto: 'Reunión' },
] as const;

const ETIQUETA_FECHA: Record<string, string> = {
  TAREA: 'Vence',
  LLAMADA: 'Cuándo',
  REUNION: 'Cuándo',
};

interface Props {
  contactoId: string;
  /** Fija la oportunidad (ficha de oportunidad) o deja elegir entre las del contacto. */
  oportunidadId?: string;
  oportunidades?: { id: string; titulo: string }[];
  responsables: { id: string; nombre: string }[];
  miMembresia: string;
}

/** Registrar una nota, tarea, llamada o reunión. Los campos cambian según el tipo. */
export function NuevaActividad({ contactoId, oportunidadId, oportunidades = [], responsables, miMembresia }: Props) {
  const [tipo, setTipo] = useState<string>('NOTA');
  const esNota = tipo === 'NOTA';

  return (
    <Formulario accion={crear} boton={`Guardar ${TIPOS.find((t) => t.valor === tipo)?.texto.toLowerCase()}`} limpiarAlGuardar className="formulario actividad-nueva">
      <input type="hidden" name="contactoId" value={contactoId} />
      {oportunidadId && <input type="hidden" name="oportunidadId" value={oportunidadId} />}

      <div className="segmentos" role="radiogroup" aria-label="Tipo de actividad">
        {TIPOS.map((t) => (
          <label key={t.valor} className={tipo === t.valor ? 'activo' : undefined}>
            <input
              type="radio"
              name="tipo"
              value={t.valor}
              checked={tipo === t.valor}
              onChange={() => setTipo(t.valor)}
              className="oculto"
            />
            {t.texto}
          </label>
        ))}
      </div>

      {!esNota && (
        <div className="campo">
          <label htmlFor="act-titulo">{tipo === 'TAREA' ? 'Qué hay que hacer *' : 'Asunto *'}</label>
          <input
            id="act-titulo"
            name="titulo"
            required
            placeholder={tipo === 'TAREA' ? 'Ej.: Llamar para confirmar la cita' : ''}
          />
        </div>
      )}

      <div className="campo">
        <label htmlFor="act-detalle">{esNota ? 'Nota *' : 'Detalle'}</label>
        <textarea id="act-detalle" name="detalle" rows={esNota ? 3 : 2} required={esNota} />
      </div>

      {!esNota && (
        <div className={tipo === 'TAREA' ? 'pareja' : undefined}>
          <div className="campo">
            <label htmlFor="act-fecha">{ETIQUETA_FECHA[tipo]}</label>
            <input id="act-fecha" name="fecha" type="datetime-local" />
          </div>
          {tipo === 'TAREA' && (
            <div className="campo">
              <label htmlFor="act-asignado">Asignar a</label>
              <select id="act-asignado" name="asignadoId" defaultValue={miMembresia}>
                {responsables.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nombre}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {!oportunidadId && oportunidades.length > 0 && (
        <div className="campo">
          <label htmlFor="act-oportunidad">Sobre la oportunidad</label>
          <select id="act-oportunidad" name="oportunidadId" defaultValue="">
            <option value="">Ninguna en particular</option>
            {oportunidades.map((o) => (
              <option key={o.id} value={o.id}>
                {o.titulo}
              </option>
            ))}
          </select>
        </div>
      )}
    </Formulario>
  );
}
