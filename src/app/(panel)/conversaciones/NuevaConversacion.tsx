'use client';
import { useState } from 'react';
import type { TipoCanal } from '@/canales/comun.ts';
import type { Estado } from '@/componentes/Formulario.tsx';
import { Redactar } from './Redactar.tsx';

/** Escribirle a un contacto por el canal que se elija. */
export function NuevaConversacion({
  canales,
  accion,
}: {
  canales: { id: string; tipo: TipoCanal; nombre: string }[];
  accion: (previo: Estado, datos: FormData) => Promise<Estado>;
}) {
  const [canalId, setCanalId] = useState(canales[0]?.id ?? '');
  const canal = canales.find((c) => c.id === canalId);
  if (!canal) return null;

  return (
    <div className="nueva-conversacion">
      <div className="campo">
        <label htmlFor="canal-nuevo">Escribir por</label>
        <select id="canal-nuevo" value={canalId} onChange={(e) => setCanalId(e.target.value)}>
          {canales.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      <Redactar
        key={canal.id}
        accion={async (previo, datos) => {
          datos.set('canalId', canal.id);
          return accion(previo, datos);
        }}
        tipo={canal.tipo}
        soloPlantilla={canal.tipo === 'WHATSAPP'}
      />
      {canal.tipo === 'WHATSAPP' && (
        <p className="tenue" style={{ marginTop: 6 }}>
          Si el cliente ya te escribió en las últimas 24 h, responde desde su conversación.
        </p>
      )}
    </div>
  );
}
