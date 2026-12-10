'use client';
import { useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import { TIPOS_BLOQUE, type Bloque, type TipoBloque } from '@/captura/reglas.ts';

interface Opciones {
  formularios: { id: string; nombre: string }[];
  calendarios: { id: string; nombre: string }[];
}

export interface DatosPagina {
  nombre: string;
  slug: string;
  titulo: string;
  color: string;
  bloques: Bloque[];
}

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

function bloqueNuevo(tipo: TipoBloque, o: Opciones): Bloque {
  switch (tipo) {
    case 'ENCABEZADO':
      return { tipo, titulo: '', subtitulo: '', imagen: '' };
    case 'TEXTO':
      return { tipo, titulo: '', texto: '' };
    case 'LISTA':
      return { tipo, titulo: '', items: [''] };
    case 'IMAGEN':
      return { tipo, url: '', alt: '' };
    case 'FORMULARIO':
      return { tipo, formularioId: o.formularios[0]?.id ?? '' };
    case 'RESERVA':
      return { tipo, calendarioId: o.calendarios[0]?.id ?? '', texto: 'Reserva tu cita' };
    case 'BOTON':
      return { tipo, texto: 'Escríbenos por WhatsApp', url: 'https://wa.me/' };
  }
}

export function EditorPagina({ inicial, opciones, accion, nuevo }: { inicial: DatosPagina; opciones: Opciones; accion: Accion; nuevo: boolean }) {
  const [bloques, setBloques] = useState<Bloque[]>(inicial.bloques);
  const [tipo, setTipo] = useState<TipoBloque>('TEXTO');
  const cambiar = (i: number, parcial: Record<string, unknown>) =>
    setBloques((x) => x.map((b, j) => (j === i ? ({ ...b, ...parcial } as Bloque) : b)));
  const mover = (i: number, d: number) =>
    setBloques((x) => {
      const y = [...x];
      const [b] = y.splice(i, 1);
      y.splice(i + d, 0, b);
      return y;
    });

  return (
    <Formulario accion={accion} boton={nuevo ? 'Crear página' : 'Guardar'} className="formulario editor-automatizacion">
      <input type="hidden" name="bloques" value={JSON.stringify(bloques)} />
      <div className="pareja">
        <div className="campo">
          <label htmlFor="p-nombre">Nombre interno</label>
          <input id="p-nombre" name="nombre" defaultValue={inicial.nombre} required maxLength={120} placeholder="Seguro de vida - Facebook" />
        </div>
        <div className="campo">
          <label htmlFor="p-slug">Dirección</label>
          <input id="p-slug" name="slug" defaultValue={inicial.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="se arma del nombre" />
        </div>
      </div>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="p-titulo">Título de la pestaña</label>
          <input id="p-titulo" name="titulo" defaultValue={inicial.titulo} maxLength={160} />
        </div>
        <div className="campo">
          <label htmlFor="p-color">Color principal</label>
          <input id="p-color" name="color" type="color" defaultValue={inicial.color} />
        </div>
      </div>

      <section className="bloque-automatizacion">
        <h3>Bloques</h3>
        <ol className="pasos">
          {bloques.map((b, i) => {
            const id = `b-${i}`;
            return (
              <li key={i} className="paso">
                <header>
                  <span className="numero-paso">{i + 1}</span>
                  <strong>{TIPOS_BLOQUE[b.tipo]}</strong>
                  <span className="acciones-paso">
                    <button type="button" className="enlace" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir bloque ${i + 1}`}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className="enlace"
                      onClick={() => mover(i, 1)}
                      disabled={i === bloques.length - 1}
                      aria-label={`Bajar bloque ${i + 1}`}
                    >
                      ↓
                    </button>
                    <button type="button" className="enlace" onClick={() => setBloques((x) => x.filter((_, j) => j !== i))} aria-label={`Quitar bloque ${i + 1}`}>
                      Quitar
                    </button>
                  </span>
                </header>

                {b.tipo === 'ENCABEZADO' && (
                  <>
                    <div className="campo">
                      <label htmlFor={`${id}-titulo`}>Título</label>
                      <input id={`${id}-titulo`} value={b.titulo} maxLength={160} onChange={(e) => cambiar(i, { titulo: e.target.value })} />
                    </div>
                    <div className="campo">
                      <label htmlFor={`${id}-sub`}>Subtítulo</label>
                      <textarea id={`${id}-sub`} rows={2} value={b.subtitulo} maxLength={400} onChange={(e) => cambiar(i, { subtitulo: e.target.value })} />
                    </div>
                    <div className="campo">
                      <label htmlFor={`${id}-img`}>Imagen (dirección https, opcional)</label>
                      <input id={`${id}-img`} value={b.imagen} maxLength={500} onChange={(e) => cambiar(i, { imagen: e.target.value })} />
                    </div>
                  </>
                )}
                {(b.tipo === 'TEXTO' || b.tipo === 'LISTA') && (
                  <div className="campo">
                    <label htmlFor={`${id}-titulo`}>Título (opcional)</label>
                    <input id={`${id}-titulo`} value={b.titulo} maxLength={160} onChange={(e) => cambiar(i, { titulo: e.target.value })} />
                  </div>
                )}
                {b.tipo === 'TEXTO' && (
                  <div className="campo">
                    <label htmlFor={`${id}-texto`}>Texto</label>
                    <textarea id={`${id}-texto`} rows={4} value={b.texto} maxLength={5000} onChange={(e) => cambiar(i, { texto: e.target.value })} />
                    <span className="ayuda">Deja una línea en blanco para separar párrafos.</span>
                  </div>
                )}
                {b.tipo === 'LISTA' && (
                  <div className="campo">
                    <label htmlFor={`${id}-items`}>Puntos (uno por línea)</label>
                    <textarea
                      id={`${id}-items`}
                      rows={4}
                      value={b.items.join('\n')}
                      onChange={(e) => cambiar(i, { items: e.target.value.split('\n').slice(0, 12) })}
                      onBlur={(e) => cambiar(i, { items: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean).slice(0, 12) })}
                    />
                  </div>
                )}
                {b.tipo === 'IMAGEN' && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${id}-url`}>Dirección de la imagen (https)</label>
                      <input id={`${id}-url`} value={b.url} maxLength={500} onChange={(e) => cambiar(i, { url: e.target.value })} />
                    </div>
                    <div className="campo">
                      <label htmlFor={`${id}-alt`}>Qué muestra (para lectores de pantalla)</label>
                      <input id={`${id}-alt`} value={b.alt} maxLength={200} onChange={(e) => cambiar(i, { alt: e.target.value })} />
                    </div>
                  </div>
                )}
                {b.tipo === 'BOTON' && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${id}-texto`}>Texto</label>
                      <input id={`${id}-texto`} value={b.texto} maxLength={80} onChange={(e) => cambiar(i, { texto: e.target.value })} />
                    </div>
                    <div className="campo">
                      <label htmlFor={`${id}-url`}>Lleva a</label>
                      <input id={`${id}-url`} value={b.url} maxLength={500} onChange={(e) => cambiar(i, { url: e.target.value })} />
                      <span className="ayuda">https://…, mailto:… o tel:…</span>
                    </div>
                  </div>
                )}
                {b.tipo === 'FORMULARIO' && (
                  <div className="campo">
                    <label htmlFor={`${id}-form`}>Formulario</label>
                    {opciones.formularios.length ? (
                      <select id={`${id}-form`} value={b.formularioId} onChange={(e) => cambiar(i, { formularioId: e.target.value })}>
                        {opciones.formularios.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.nombre}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span className="ayuda">Primero crea un formulario en la pestaña Formularios.</span>
                    )}
                  </div>
                )}
                {b.tipo === 'RESERVA' && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${id}-cal`}>Calendario</label>
                      {opciones.calendarios.length ? (
                        <select id={`${id}-cal`} value={b.calendarioId} onChange={(e) => cambiar(i, { calendarioId: e.target.value })}>
                          {opciones.calendarios.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.nombre}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="ayuda">Primero crea un calendario de reserva.</span>
                      )}
                    </div>
                    <div className="campo">
                      <label htmlFor={`${id}-texto`}>Texto del botón</label>
                      <input id={`${id}-texto`} value={b.texto} maxLength={120} onChange={(e) => cambiar(i, { texto: e.target.value })} />
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="agregar-paso">
          <label htmlFor="nuevo-bloque" className="oculto">
            Tipo de bloque
          </label>
          <select id="nuevo-bloque" value={tipo} onChange={(e) => setTipo(e.target.value as TipoBloque)}>
            {(Object.keys(TIPOS_BLOQUE) as TipoBloque[]).map((k) => (
              <option key={k} value={k}>
                {TIPOS_BLOQUE[k]}
              </option>
            ))}
          </select>
          <button type="button" className="secundario" onClick={() => setBloques((x) => [...x, bloqueNuevo(tipo, opciones)])}>
            Agregar bloque
          </button>
        </div>
      </section>
    </Formulario>
  );
}
