'use client';
import { Formulario } from '@/componentes/Formulario.tsx';
import { agendar } from './acciones.ts';

/** Formulario para agendar una cita con un contacto, desde su ficha. */
export function AgendarCita({
  contactoId,
  responsables,
  miMembresia,
  tituloSugerido,
}: {
  contactoId: string;
  responsables: { id: string; nombre: string }[];
  miMembresia: string;
  tituloSugerido: string;
}) {
  return (
    <details className="agregar">
      <summary>Agendar cita</summary>
      <Formulario accion={agendar} boton="Agendar" limpiarAlGuardar>
        <input type="hidden" name="contactoId" value={contactoId} />
        <div className="campo">
          <label htmlFor="cita-titulo">Título</label>
          <input id="cita-titulo" name="titulo" defaultValue={tituloSugerido} required maxLength={200} />
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="cita-inicio">Día y hora</label>
            <input id="cita-inicio" name="inicio" type="datetime-local" required />
          </div>
          <div className="campo">
            <label htmlFor="cita-duracion">Duración</label>
            <select id="cita-duracion" name="duracion" defaultValue="30">
              {[15, 30, 45, 60, 90, 120].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60} h${m % 60 ? ` ${m % 60} min` : ''}`}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="cita-responsable">Atiende</label>
            <select id="cita-responsable" name="responsableId" defaultValue={miMembresia}>
              {responsables.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="cita-lugar">Lugar o enlace</label>
            <input id="cita-lugar" name="lugar" maxLength={300} placeholder="Oficina, Zoom, Meet…" />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="cita-notas">Notas</label>
          <textarea id="cita-notas" name="notas" rows={2} maxLength={2000} />
        </div>
        <label className="casilla-texto">
          <input type="checkbox" name="aunAsi" value="1" />
          Agendar igual si se cruza con otra cita
        </label>
      </Formulario>
    </details>
  );
}
