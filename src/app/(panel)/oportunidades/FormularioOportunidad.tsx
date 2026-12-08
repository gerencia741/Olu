import { CamposFormulario } from '@/componentes/CamposFormulario.tsx';
import { Formulario } from '@/componentes/Formulario.tsx';
import type { DefCampo, Valores } from '@/nucleo/campos.ts';
import { guardar } from './acciones.ts';

const FILAS_PRODUCTO = 3;

interface Props {
  id: string | null;
  moneda: string;
  miMembresia: string;
  embudos: { id: string; nombre: string; etapas: { id: string; nombre: string }[] }[];
  contactos: { id: string; nombre: string }[];
  productos: { id: string; nombre: string; precio: number }[];
  responsables: { id: string; nombre: string }[];
  defs: DefCampo[];
  inicial: {
    titulo?: string;
    contactoId?: string;
    etapaId?: string;
    propietarioId?: string | null;
    valor?: number;
    cierreEstimado?: string;
    motivoPerdida?: string;
    campos?: Valores;
    lineas?: { productoId: string; cantidad: number }[];
  };
}

export function FormularioOportunidad(p: Props) {
  const lineas = [...(p.inicial.lineas ?? [])];
  // Siempre al menos una fila libre para agregar otro producto.
  const filas = Math.max(FILAS_PRODUCTO, lineas.length + 1);
  while (lineas.length < filas) lineas.push({ productoId: '', cantidad: 1 });

  return (
    <Formulario accion={guardar.bind(null, p.id)} boton={p.id ? 'Guardar cambios' : 'Crear oportunidad'}>
      <div className="campo">
        <label htmlFor="titulo">Título *</label>
        <input id="titulo" name="titulo" required defaultValue={p.inicial.titulo} placeholder="Qué se está vendiendo y a quién" />
      </div>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="contactoId">Contacto *</label>
          <select id="contactoId" name="contactoId" required defaultValue={p.inicial.contactoId ?? ''}>
            <option value="" disabled>
              Elige un contacto
            </option>
            {p.contactos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="etapaId">Etapa *</label>
          <select id="etapaId" name="etapaId" required defaultValue={p.inicial.etapaId}>
            {p.embudos.map((e) => (
              <optgroup key={e.id} label={e.nombre}>
                {e.etapas.map((et) => (
                  <option key={et.id} value={et.id}>
                    {et.nombre}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
      </div>

      {p.productos.length > 0 && (
        <fieldset className="lineas">
          <legend>Productos</legend>
          {lineas.map((l, i) => (
            <div className="linea" key={i}>
              <select name="producto" defaultValue={l.productoId} aria-label={`Producto ${i + 1}`}>
                <option value="">—</option>
                {p.productos.map((pr) => (
                  <option key={pr.id} value={pr.id}>
                    {pr.nombre}
                    {pr.precio > 0 ? ` · ${pr.precio.toLocaleString('es-EC')} ${p.moneda}` : ''}
                  </option>
                ))}
              </select>
              <input name="cantidad" type="number" min="1" defaultValue={l.cantidad} aria-label={`Cantidad ${i + 1}`} />
            </div>
          ))}
          <span className="ayuda">Si dejas el valor vacío, se calcula con el precio de catálogo de estos productos.</span>
        </fieldset>
      )}

      <div className="pareja">
        <div className="campo">
          <label htmlFor="valor">Valor ({p.moneda})</label>
          <input id="valor" name="valor" type="number" step="0.01" min="0" defaultValue={p.inicial.valor ?? ''} />
        </div>
        <div className="campo">
          <label htmlFor="cierreEstimado">Cierre estimado</label>
          <input id="cierreEstimado" name="cierreEstimado" type="date" defaultValue={p.inicial.cierreEstimado} />
        </div>
      </div>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="propietarioId">Responsable</label>
          <select id="propietarioId" name="propietarioId" defaultValue={p.inicial.propietarioId ?? p.miMembresia}>
            {p.responsables.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="motivoPerdida">Motivo si se pierde</label>
          <input id="motivoPerdida" name="motivoPerdida" defaultValue={p.inicial.motivoPerdida} placeholder="Precio, competencia…" />
        </div>
      </div>

      <CamposFormulario defs={p.defs} valores={p.inicial.campos} />
    </Formulario>
  );
}
