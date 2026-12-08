import { CamposFormulario } from '@/componentes/CamposFormulario.tsx';
import { Formulario } from '@/componentes/Formulario.tsx';
import type { Valores, DefCampo } from '@/nucleo/campos.ts';
import { guardar } from './acciones.ts';

interface Props {
  id: string | null;
  defs: DefCampo[];
  responsables: { id: string; nombre: string }[];
  miMembresia: string;
  contacto?: {
    nombres: string;
    apellidos: string;
    email: string | null;
    telefono: string | null;
    origen: string | null;
    etiquetas: string[];
    propietarioId: string | null;
    campos: Valores;
  };
}

export function FormularioContacto({ id, defs, responsables, miMembresia, contacto }: Props) {
  return (
    <Formulario accion={guardar.bind(null, id)} boton={id ? 'Guardar cambios' : 'Crear contacto'}>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="nombres">Nombres *</label>
          <input id="nombres" name="nombres" required defaultValue={contacto?.nombres} />
        </div>
        <div className="campo">
          <label htmlFor="apellidos">Apellidos</label>
          <input id="apellidos" name="apellidos" defaultValue={contacto?.apellidos} />
        </div>
      </div>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="email">Correo</label>
          <input id="email" name="email" type="email" defaultValue={contacto?.email ?? ''} />
        </div>
        <div className="campo">
          <label htmlFor="telefono">Teléfono</label>
          <input id="telefono" name="telefono" type="tel" defaultValue={contacto?.telefono ?? ''} />
        </div>
      </div>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="origen">Origen</label>
          <input id="origen" name="origen" placeholder="Web, referido, feria…" defaultValue={contacto?.origen ?? ''} />
        </div>
        <div className="campo">
          <label htmlFor="etiquetas">Etiquetas</label>
          <input id="etiquetas" name="etiquetas" placeholder="Separadas por coma" defaultValue={contacto?.etiquetas.join(', ')} />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="propietarioId">Responsable</label>
        <select id="propietarioId" name="propietarioId" defaultValue={contacto?.propietarioId ?? miMembresia}>
          {responsables.map((r) => (
            <option key={r.id} value={r.id}>
              {r.nombre}
            </option>
          ))}
        </select>
      </div>

      <CamposFormulario defs={defs} valores={contacto?.campos} />
    </Formulario>
  );
}
