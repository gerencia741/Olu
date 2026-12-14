'use client';
import { useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import {
  CON_OPCIONES,
  CON_SALTOS,
  FIN,
  preguntaNueva,
  rangoPuntaje,
  TIPOS_PREGUNTA,
  type Opcion,
  type Pregunta,
  type Resultado,
  type TipoPregunta,
} from '@/encuestas/reglas.ts';

export interface DatosEncuesta {
  nombre: string;
  slug: string;
  titulo: string;
  descripcion: string | null;
  preguntas: Pregunta[];
  resultados: Resultado[];
  pedirDatos: boolean;
  gracias: string;
  responsableId: string | null;
  etiquetas: string[];
  activo: boolean;
}

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

export function EditorEncuesta({
  inicial,
  disponibles,
  personas,
  accion,
  nueva,
}: {
  inicial: DatosEncuesta;
  disponibles: { clave: string; etiqueta: string; sensible: boolean }[];
  personas: { id: string; nombre: string }[];
  accion: Accion;
  nueva: boolean;
}) {
  const [ps, setPs] = useState<Pregunta[]>(inicial.preguntas);
  const [rs, setRs] = useState<Resultado[]>(inicial.resultados);
  const [pedirDatos, setPedirDatos] = useState(inicial.pedirDatos);
  const [tipoNuevo, setTipoNuevo] = useState<TipoPregunta>('OPCION');

  const cambiar = (i: number, parcial: Partial<Pregunta>) => setPs((x) => x.map((p, j) => (j === i ? { ...p, ...parcial } : p)));
  const cambiarOpcion = (i: number, k: number, parcial: Partial<Opcion>) =>
    setPs((x) => x.map((p, j) => (j === i ? { ...p, opciones: p.opciones.map((o, m) => (m === k ? { ...o, ...parcial } : o)) } : p)));
  const mover = (i: number, d: number) =>
    setPs((x) => {
      const y = [...x];
      const [p] = y.splice(i, 1);
      y.splice(i + d, 0, p);
      return y;
    });
  const cambiarTipo = (i: number, tipo: TipoPregunta) =>
    setPs((x) =>
      x.map((p, j) => {
        if (j !== i) return p;
        const base = preguntaNueva(tipo, x);
        const opciones = !CON_OPCIONES.includes(tipo) ? [] : tipo === 'SI_NO' ? base.opciones : p.opciones.length >= 2 ? p.opciones : base.opciones;
        return { ...p, tipo, opciones: opciones.map((o) => (CON_SALTOS.includes(tipo) ? o : { ...o, ir: '' })) };
      }),
    );
  const rango = rangoPuntaje(ps);
  const hayPuntos = ps.some((p) => p.opciones.some((o) => o.puntos !== 0));

  return (
    <Formulario accion={accion} boton={nueva ? 'Crear encuesta' : 'Guardar'}>
      <input type="hidden" name="preguntas" value={JSON.stringify(ps)} />
      <input type="hidden" name="resultados" value={JSON.stringify(rs)} />
      <input type="hidden" name="pedirDatos" value={pedirDatos ? '1' : ''} />
      <div className="pareja">
        <div className="campo">
          <label htmlFor="e-nombre">Nombre interno</label>
          <input id="e-nombre" name="nombre" defaultValue={inicial.nombre} required maxLength={120} placeholder="Calificar prospectos" />
        </div>
        <div className="campo">
          <label htmlFor="e-slug">Dirección</label>
          <input id="e-slug" name="slug" defaultValue={inicial.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="se arma del nombre" />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="e-titulo">Título (lo ve la persona)</label>
        <input id="e-titulo" name="titulo" defaultValue={inicial.titulo} maxLength={160} placeholder="Cuéntanos qué buscas" />
      </div>
      <div className="campo">
        <label htmlFor="e-descripcion">Portada (opcional)</label>
        <textarea id="e-descripcion" name="descripcion" rows={2} defaultValue={inicial.descripcion ?? ''} maxLength={1000} />
        <span className="ayuda">Si la escribes, se muestra con un botón «Empezar» antes de la primera pregunta.</span>
      </div>

      <fieldset className="preguntas-editor">
        <legend>Preguntas (una por paso)</legend>
        <ol>
          {ps.map((p, i) => {
            const despues = ps.slice(i + 1);
            return (
              <li key={p.id} className="pregunta-editor">
                <div className="cabeza-pregunta">
                  <strong>{i + 1}.</strong>
                  <select aria-label={`Tipo de la pregunta ${i + 1}`} value={p.tipo} onChange={(e) => cambiarTipo(i, e.target.value as TipoPregunta)}>
                    {(Object.keys(TIPOS_PREGUNTA) as TipoPregunta[]).map((t) => (
                      <option key={t} value={t}>
                        {TIPOS_PREGUNTA[t]}
                      </option>
                    ))}
                  </select>
                  <label className="casilla-texto">
                    <input type="checkbox" checked={p.obligatoria} onChange={(e) => cambiar(i, { obligatoria: e.target.checked })} /> Obligatoria
                  </label>
                  <span className="acciones-paso">
                    <button type="button" className="enlace" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir la pregunta ${i + 1}`}>
                      ↑
                    </button>
                    <button type="button" className="enlace" onClick={() => mover(i, 1)} disabled={i === ps.length - 1} aria-label={`Bajar la pregunta ${i + 1}`}>
                      ↓
                    </button>
                    <button type="button" className="enlace" onClick={() => setPs((x) => x.filter((_, j) => j !== i))} aria-label={`Quitar la pregunta ${i + 1}`}>
                      Quitar
                    </button>
                  </span>
                </div>
                <input aria-label={`Texto de la pregunta ${i + 1}`} value={p.titulo} maxLength={300} placeholder="Escribe la pregunta" onChange={(e) => cambiar(i, { titulo: e.target.value })} />
                <input aria-label={`Ayuda de la pregunta ${i + 1}`} value={p.ayuda} maxLength={500} placeholder="Aclaración (opcional)" onChange={(e) => cambiar(i, { ayuda: e.target.value })} />

                {CON_OPCIONES.includes(p.tipo) && (
                  <table className="opciones-editor">
                    <thead>
                      <tr>
                        <th>Opción</th>
                        <th>Puntos</th>
                        {CON_SALTOS.includes(p.tipo) && <th>Después</th>}
                        <th />
                      </tr>
                    </thead>
                    <tbody>
                      {p.opciones.map((o, k) => (
                        <tr key={k}>
                          <td>
                            <input aria-label={`Opción ${k + 1} de la pregunta ${i + 1}`} value={o.texto} maxLength={200} onChange={(e) => cambiarOpcion(i, k, { texto: e.target.value })} />
                          </td>
                          <td>
                            <input
                              aria-label={`Puntos de la opción ${k + 1}`}
                              type="number"
                              className="corto"
                              value={o.puntos}
                              onChange={(e) => cambiarOpcion(i, k, { puntos: Math.trunc(Number(e.target.value) || 0) })}
                            />
                          </td>
                          {CON_SALTOS.includes(p.tipo) && (
                            <td>
                              <select aria-label={`A dónde va la opción ${k + 1}`} value={o.ir} onChange={(e) => cambiarOpcion(i, k, { ir: e.target.value })}>
                                <option value="">Sigue con la próxima</option>
                                {despues.map((d) => (
                                  <option key={d.id} value={d.id}>
                                    Salta a la {ps.indexOf(d) + 1}. {d.titulo.slice(0, 40)}
                                  </option>
                                ))}
                                <option value={FIN}>Termina la encuesta</option>
                              </select>
                            </td>
                          )}
                          <td>
                            {p.tipo !== 'SI_NO' && p.opciones.length > 2 && (
                              <button type="button" className="enlace" onClick={() => cambiar(i, { opciones: p.opciones.filter((_, m) => m !== k) })} aria-label={`Quitar la opción ${k + 1}`}>
                                Quitar
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {(p.tipo === 'OPCION' || p.tipo === 'VARIAS') && p.opciones.length < 20 && (
                  <button type="button" className="enlace" onClick={() => cambiar(i, { opciones: [...p.opciones, { texto: `Opción ${p.opciones.length + 1}`, puntos: 0, ir: '' }] })}>
                    + Opción
                  </button>
                )}

                {pedirDatos && disponibles.length > 0 && (
                  <div className="campo guardar-en">
                    <label htmlFor={`e-guardar-${p.id}`}>Guardar la respuesta en</label>
                    <select id={`e-guardar-${p.id}`} value={p.guardarEn} onChange={(e) => cambiar(i, { guardarEn: e.target.value })}>
                      <option value="">No guardar en la ficha</option>
                      {disponibles.map((d) => (
                        <option key={d.clave} value={d.clave} disabled={ps.some((x, j) => j !== i && x.guardarEn === d.clave)}>
                          {d.etiqueta}
                          {d.sensible ? ' (confidencial)' : ''}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="agregar-paso">
          <label htmlFor="e-tipo-nuevo" className="oculto">
            Tipo de pregunta
          </label>
          <select id="e-tipo-nuevo" value={tipoNuevo} onChange={(e) => setTipoNuevo(e.target.value as TipoPregunta)}>
            {(Object.keys(TIPOS_PREGUNTA) as TipoPregunta[]).map((t) => (
              <option key={t} value={t}>
                {TIPOS_PREGUNTA[t]}
              </option>
            ))}
          </select>
          <button type="button" className="secundario" disabled={ps.length >= 50} onClick={() => setPs((x) => [...x, preguntaNueva(tipoNuevo, x)])}>
            Agregar pregunta
          </button>
        </div>
        <p className="ayuda">Los saltos solo van hacia adelante. Las respuestas a preguntas que la persona se saltó no se guardan.</p>
      </fieldset>

      <fieldset className="preguntas-editor">
        <legend>Resultados por puntaje (opcional)</legend>
        <p className="ayuda">
          {hayPuntos ? `Con estas preguntas el puntaje va de ${rango.min} a ${rango.max}. ` : 'Pon puntos a las opciones para calcular un puntaje. '}
          Al terminar se muestra el primer resultado que corresponda y su etiqueta se le pone al contacto.
        </p>
        {rs.map((r, i) => (
          <div key={i} className="resultado-editor">
            <div className="pareja cuatro">
              <div className="campo">
                <label htmlFor={`r-desde-${i}`}>Desde</label>
                <input id={`r-desde-${i}`} type="number" value={r.desde} onChange={(e) => setRs((x) => x.map((y, j) => (j === i ? { ...y, desde: Math.trunc(Number(e.target.value) || 0) } : y)))} />
              </div>
              <div className="campo">
                <label htmlFor={`r-hasta-${i}`}>Hasta</label>
                <input id={`r-hasta-${i}`} type="number" value={r.hasta} onChange={(e) => setRs((x) => x.map((y, j) => (j === i ? { ...y, hasta: Math.trunc(Number(e.target.value) || 0) } : y)))} />
              </div>
              <div className="campo">
                <label htmlFor={`r-titulo-${i}`}>Título</label>
                <input id={`r-titulo-${i}`} value={r.titulo} maxLength={160} onChange={(e) => setRs((x) => x.map((y, j) => (j === i ? { ...y, titulo: e.target.value } : y)))} />
              </div>
              <div className="campo">
                <label htmlFor={`r-etiqueta-${i}`}>Etiqueta</label>
                <input id={`r-etiqueta-${i}`} value={r.etiqueta} maxLength={60} placeholder="opcional" onChange={(e) => setRs((x) => x.map((y, j) => (j === i ? { ...y, etiqueta: e.target.value } : y)))} />
              </div>
            </div>
            <div className="campo">
              <label htmlFor={`r-texto-${i}`}>Lo que ve al terminar</label>
              <textarea id={`r-texto-${i}`} rows={2} value={r.texto} maxLength={2000} onChange={(e) => setRs((x) => x.map((y, j) => (j === i ? { ...y, texto: e.target.value } : y)))} />
            </div>
            <button type="button" className="enlace" onClick={() => setRs((x) => x.filter((_, j) => j !== i))}>
              Quitar resultado
            </button>
          </div>
        ))}
        {rs.length < 10 && (
          <button type="button" className="secundario" onClick={() => setRs((x) => [...x, { desde: rango.min, hasta: rango.max, titulo: '', texto: '', etiqueta: '' }])}>
            Agregar resultado
          </button>
        )}
      </fieldset>

      <label className="casilla-texto">
        <input type="checkbox" checked={pedirDatos} onChange={(e) => setPedirDatos(e.target.checked)} />
        Al final, pedir nombre y correo o teléfono (crea o completa el contacto)
      </label>
      {!pedirDatos && <p className="ayuda">Sin datos, las respuestas quedan anónimas: no se crea contacto ni corre ninguna automatización.</p>}
      <div className="pareja">
        <div className="campo">
          <label htmlFor="e-responsable">Contactos nuevos para</label>
          <select id="e-responsable" name="responsableId" defaultValue={inicial.responsableId ?? ''}>
            <option value="">Sin responsable (los ve gerencia)</option>
            {personas.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="e-etiquetas">Etiquetas para el contacto</label>
          <input id="e-etiquetas" name="etiquetas" defaultValue={inicial.etiquetas.join(', ')} placeholder="encuesta" />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="e-gracias">Mensaje al terminar</label>
        <textarea id="e-gracias" name="gracias" rows={2} defaultValue={inicial.gracias} maxLength={1000} />
      </div>
      <label className="casilla-texto">
        <input type="checkbox" name="activo" value="1" defaultChecked={inicial.activo} />
        Recibe respuestas
      </label>
    </Formulario>
  );
}
