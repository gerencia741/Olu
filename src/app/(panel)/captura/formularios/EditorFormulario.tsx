'use client';
import { useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import { CAMPOS_BASE, type CampoBase, type CampoFormulario } from '@/captura/reglas.ts';

export interface DatosFormulario {
  nombre: string;
  slug: string;
  titulo: string;
  descripcion: string | null;
  campos: CampoFormulario[];
  boton: string;
  gracias: string;
  redirigirA: string | null;
  responsableId: string | null;
  etiquetas: string[];
  activo: boolean;
}

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

export function EditorFormulario({
  inicial,
  disponibles,
  personas,
  accion,
  nuevo,
}: {
  inicial: DatosFormulario;
  disponibles: { clave: string; etiqueta: string; sensible: boolean }[];
  personas: { id: string; nombre: string }[];
  accion: Accion;
  nuevo: boolean;
}) {
  const [campos, setCampos] = useState<CampoFormulario[]>(inicial.campos);
  const opciones = [
    ...(Object.keys(CAMPOS_BASE) as CampoBase[]).map((k) => ({ clave: k, etiqueta: CAMPOS_BASE[k].etiqueta, sensible: false })),
    ...disponibles,
  ].filter((o) => !campos.some((c) => c.clave === o.clave));
  const [agregar, setAgregar] = useState('');

  const cambiar = (i: number, parcial: Partial<CampoFormulario>) => setCampos((x) => x.map((c, j) => (j === i ? { ...c, ...parcial } : c)));
  const mover = (i: number, d: number) =>
    setCampos((x) => {
      const y = [...x];
      const [c] = y.splice(i, 1);
      y.splice(i + d, 0, c);
      return y;
    });
  const sensible = (clave: string) => disponibles.find((d) => d.clave === clave)?.sensible;

  return (
    <Formulario accion={accion} boton={nuevo ? 'Crear formulario' : 'Guardar'}>
      <input type="hidden" name="campos" value={JSON.stringify(campos)} />
      <div className="pareja">
        <div className="campo">
          <label htmlFor="f-nombre">Nombre interno</label>
          <input id="f-nombre" name="nombre" defaultValue={inicial.nombre} required maxLength={120} placeholder="Cotización web" />
        </div>
        <div className="campo">
          <label htmlFor="f-slug">Dirección</label>
          <input id="f-slug" name="slug" defaultValue={inicial.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="se arma del nombre" />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="f-titulo">Título (lo ve la persona)</label>
        <input id="f-titulo" name="titulo" defaultValue={inicial.titulo} maxLength={160} placeholder="Pide tu cotización" />
      </div>
      <div className="campo">
        <label htmlFor="f-descripcion">Texto de introducción</label>
        <textarea id="f-descripcion" name="descripcion" rows={2} defaultValue={inicial.descripcion ?? ''} maxLength={1000} />
      </div>

      <fieldset className="campos-formulario">
        <legend>Campos</legend>
        <ol>
          {campos.map((c, i) => (
            <li key={c.clave}>
              <input
                aria-label={`Etiqueta del campo ${i + 1}`}
                value={c.etiqueta}
                maxLength={120}
                onChange={(e) => cambiar(i, { etiqueta: e.target.value })}
              />
              <span className="tenue">
                {c.clave.startsWith('campo.') ? 'campo propio' : CAMPOS_BASE[c.clave as CampoBase]?.etiqueta}
                {sensible(c.clave) ? ' · confidencial' : ''}
              </span>
              <label className="casilla-texto">
                <input
                  type="checkbox"
                  checked={c.obligatorio}
                  disabled={c.clave === 'nombres'}
                  onChange={(e) => cambiar(i, { obligatorio: e.target.checked })}
                />
                Obligatorio
              </label>
              <span className="acciones-paso">
                <button type="button" className="enlace" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir ${c.etiqueta}`}>
                  ↑
                </button>
                <button
                  type="button"
                  className="enlace"
                  onClick={() => mover(i, 1)}
                  disabled={i === campos.length - 1}
                  aria-label={`Bajar ${c.etiqueta}`}
                >
                  ↓
                </button>
                {c.clave !== 'nombres' && (
                  <button type="button" className="enlace" onClick={() => setCampos((x) => x.filter((_, j) => j !== i))} aria-label={`Quitar ${c.etiqueta}`}>
                    Quitar
                  </button>
                )}
              </span>
            </li>
          ))}
        </ol>
        {opciones.length > 0 && (
          <div className="agregar-paso">
            <label htmlFor="f-agregar" className="oculto">
              Campo para agregar
            </label>
            <select id="f-agregar" value={agregar} onChange={(e) => setAgregar(e.target.value)}>
              <option value="">Elige un campo…</option>
              {opciones.map((o) => (
                <option key={o.clave} value={o.clave}>
                  {o.etiqueta}
                  {o.sensible ? ' (confidencial)' : ''}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secundario"
              disabled={!agregar}
              onClick={() => {
                const o = opciones.find((x) => x.clave === agregar);
                if (o) setCampos((x) => [...x, { clave: o.clave, etiqueta: o.etiqueta, obligatorio: false }]);
                setAgregar('');
              }}
            >
              Agregar campo
            </button>
          </div>
        )}
        <p className="ayuda">Se pide siempre el nombre y al menos el correo o el teléfono. Si la persona ya está en el CRM (mismo correo o teléfono), solo se completa lo que faltaba.</p>
      </fieldset>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="f-boton">Texto del botón</label>
          <input id="f-boton" name="boton" defaultValue={inicial.boton} maxLength={60} />
        </div>
        <div className="campo">
          <label htmlFor="f-responsable">Contactos nuevos para</label>
          <select id="f-responsable" name="responsableId" defaultValue={inicial.responsableId ?? ''}>
            <option value="">Sin responsable (los ve gerencia)</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="campo">
        <label htmlFor="f-gracias">Mensaje al enviar</label>
        <textarea id="f-gracias" name="gracias" rows={2} defaultValue={inicial.gracias} maxLength={1000} />
      </div>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="f-redirigir">Después, llevar a (opcional)</label>
          <input id="f-redirigir" name="redirigirA" defaultValue={inicial.redirigirA ?? ''} maxLength={500} placeholder="https://tusitio.com/gracias" />
        </div>
        <div className="campo">
          <label htmlFor="f-etiquetas">Etiquetas para el contacto</label>
          <input id="f-etiquetas" name="etiquetas" defaultValue={inicial.etiquetas.join(', ')} placeholder="web, cotización" />
        </div>
      </div>
      <label className="casilla-texto">
        <input type="checkbox" name="activo" value="1" defaultChecked={inicial.activo} />
        Recibe respuestas
      </label>
    </Formulario>
  );
}
