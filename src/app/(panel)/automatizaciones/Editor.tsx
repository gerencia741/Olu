'use client';
import { useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import {
  CONDICIONES,
  DISPARADORES,
  DISPARADOR_DE_MODULO,
  TIPOS_PASO,
  VARIABLES,
  VARIABLES_CITA,
  type Definicion,
  type Disparador,
  type Paso,
  type TipoPaso,
} from '@/automatizaciones/reglas.ts';

interface Opciones {
  canales: { id: string; nombre: string; tipo: string }[];
  etapas: { id: string; nombre: string }[];
  personas: { id: string; nombre: string }[];
  formularios: { id: string; nombre: string }[];
  calendarios: { id: string; nombre: string }[];
  productosSeguro: { id: string; nombre: string }[];
  modulos: string[];
}

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;

/** Un paso nuevo con valores razonables para empezar. */
function pasoNuevo(tipo: TipoPaso, o: Opciones): Paso {
  switch (tipo) {
    case 'ESPERAR':
      return { tipo, cantidad: 1, unidad: 'DIAS' };
    case 'ESPERAR_CITA':
      return { tipo, cantidad: 1, unidad: 'DIAS', momento: 'ANTES' };
    case 'ENVIAR_MENSAJE':
      return { tipo, canalId: o.canales[0]?.id ?? '', texto: '', asunto: '', plantilla: '', idioma: 'es' };
    case 'CREAR_TAREA':
      return { tipo, titulo: '', venceEnDias: 0, asignarA: 'RESPONSABLE' };
    case 'ASIGNAR':
      return { tipo, modo: 'REPARTIR', personas: [], soloSiSinResponsable: true };
    case 'ETIQUETA':
      return { tipo, accion: 'AGREGAR', etiqueta: '' };
    case 'MOVER_OPORTUNIDAD':
      return { tipo, etapaId: o.etapas[0]?.id ?? '' };
    case 'CREAR_OPORTUNIDAD':
      return { tipo, etapaId: o.etapas[0]?.id ?? '', titulo: '{{nombre_completo}}' };
    case 'NOTA':
      return { tipo, texto: '' };
    case 'CONDICION':
      return { tipo, si: 'NO_RESPONDIO', etiqueta: '' };
  }
}

export function Editor({ inicial, opciones, accion }: { inicial: Definicion; opciones: Opciones; accion: Accion }) {
  const [d, setD] = useState<Definicion>(inicial);
  const [nuevoTipo, setNuevoTipo] = useState<TipoPaso>('ENVIAR_MENSAJE');
  const f = d.filtro as Record<string, string | boolean | undefined>;

  const cambiar = (parcial: Partial<Definicion>) => setD((x) => ({ ...x, ...parcial }));
  const cambiarFiltro = (parcial: Record<string, unknown>) => setD((x) => ({ ...x, filtro: { ...x.filtro, ...parcial } }));
  const cambiarPaso = (i: number, parcial: Record<string, unknown>) =>
    setD((x) => ({ ...x, pasos: x.pasos.map((p, j) => (j === i ? ({ ...p, ...parcial } as Paso) : p)) }));
  const mover = (i: number, delta: number) =>
    setD((x) => {
      const pasos = [...x.pasos];
      const [p] = pasos.splice(i, 1);
      pasos.splice(i + delta, 0, p);
      return { ...x, pasos };
    });
  const quitar = (i: number) => setD((x) => ({ ...x, pasos: x.pasos.filter((_, j) => j !== i) }));

  const selectCanal = (idCampo: string, valor: string, alCambiar: (v: string) => void, vacio?: string) => (
    <select id={idCampo} value={valor} onChange={(e) => alCambiar(e.target.value)}>
      {vacio !== undefined && <option value="">{vacio}</option>}
      {opciones.canales.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nombre}
        </option>
      ))}
    </select>
  );
  const selectEtapa = (idCampo: string, valor: string, alCambiar: (v: string) => void) => (
    <select id={idCampo} value={valor} onChange={(e) => alCambiar(e.target.value)}>
      <option value="">Elige una etapa</option>
      {opciones.etapas.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  );

  return (
    <Formulario accion={accion} boton="Guardar automatización" className="formulario editor-automatizacion">
      <input type="hidden" name="json" value={JSON.stringify(d)} />

      <div className="campo">
        <label htmlFor="a-nombre">Nombre</label>
        <input id="a-nombre" value={d.nombre} onChange={(e) => cambiar({ nombre: e.target.value })} required maxLength={120} />
      </div>

      <section className="bloque-automatizacion">
        <h3>Cuándo empieza</h3>
        <div className="campo">
          <label htmlFor="a-disparador">Disparador</label>
          <select
            id="a-disparador"
            value={d.disparador}
            onChange={(e) => cambiar({ disparador: e.target.value as Disparador, filtro: {} })}
          >
            {(Object.keys(DISPARADORES) as Disparador[])
              .filter((k) => k === d.disparador || !DISPARADOR_DE_MODULO[k] || opciones.modulos.includes(DISPARADOR_DE_MODULO[k]!))
              .map((k) => (
              <option key={k} value={k}>
                {DISPARADORES[k]}
              </option>
            ))}
          </select>
        </div>

        {d.disparador === 'CONTACTO_CREADO' && (
          <div className="campo">
            <label htmlFor="a-origen">Solo si el origen contiene (opcional)</label>
            <input
              id="a-origen"
              value={String(f.origen ?? '')}
              onChange={(e) => cambiarFiltro({ origen: e.target.value })}
              placeholder="WhatsApp, Facebook, feria…"
            />
          </div>
        )}
        {d.disparador === 'MENSAJE_RECIBIDO' && (
          <>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="a-canal">Por el canal</label>
                {selectCanal('a-canal', String(f.canalId ?? ''), (v) => cambiarFiltro({ canalId: v }), 'Cualquier canal')}
              </div>
              <div className="campo">
                <label htmlFor="a-contiene">Si contiene alguna palabra (opcional)</label>
                <input
                  id="a-contiene"
                  value={String(f.contiene ?? '')}
                  onChange={(e) => cambiarFiltro({ contiene: e.target.value })}
                  placeholder="precio, cotizar, información"
                />
              </div>
            </div>
            <label className="casilla-texto">
              <input type="checkbox" checked={Boolean(f.soloPrimero)} onChange={(e) => cambiarFiltro({ soloPrimero: e.target.checked })} />
              Solo el primer mensaje de una conversación nueva
            </label>
          </>
        )}
        {d.disparador === 'OPORTUNIDAD_EN_ETAPA' && (
          <div className="campo">
            <label htmlFor="a-etapa">Etapa</label>
            {selectEtapa('a-etapa', String(f.etapaId ?? ''), (v) => cambiarFiltro({ etapaId: v }))}
            <span className="ayuda">También cuenta una oportunidad que se crea directamente en esa etapa.</span>
          </div>
        )}

        {d.disparador === 'FORMULARIO_ENVIADO' && (
          <div className="campo">
            <label htmlFor="a-formulario">Formulario</label>
            <select id="a-formulario" value={String(f.formularioId ?? '')} onChange={(e) => cambiarFiltro({ formularioId: e.target.value })}>
              <option value="">Cualquier formulario</option>
              {opciones.formularios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
          </div>
        )}
        {d.disparador === 'CITA_AGENDADA' && (
          <div className="campo">
            <label htmlFor="a-calendario">Calendario</label>
            <select id="a-calendario" value={String(f.calendarioId ?? '')} onChange={(e) => cambiarFiltro({ calendarioId: e.target.value })}>
              <option value="">Cualquier cita (también las que agenda el equipo)</option>
              {opciones.calendarios.map((x) => (
                <option key={x.id} value={x.id}>
                  Reservas de «{x.nombre}»
                </option>
              ))}
            </select>
            <span className="ayuda">Para recordatorios, desmarca «una sola vez» abajo: así corre con cada cita.</span>
          </div>
        )}
        {(d.disparador === 'POLIZA_EMITIDA' || d.disparador === 'POLIZA_CAIDA') && (
          <div className="campo">
            <label htmlFor="a-producto">Producto</label>
            <select id="a-producto" value={String(f.productoId ?? '')} onChange={(e) => cambiarFiltro({ productoId: e.target.value })}>
              <option value="">Cualquier producto</option>
              {opciones.productosSeguro.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
            {d.disparador === 'POLIZA_CAIDA' && <span className="ayuda">Sirve para avisar al asesor y tratar de recuperar al cliente.</span>}
          </div>
        )}

        <label className="casilla-texto">
          <input type="checkbox" checked={d.unaVezPorContacto} onChange={(e) => cambiar({ unaVezPorContacto: e.target.checked })} />
          Un mismo contacto la recorre una sola vez
        </label>
      </section>

      <section className="bloque-automatizacion">
        <h3>Qué hace</h3>
        <ol className="pasos">
          {d.pasos.map((p, i) => {
            const pid = `paso-${i}`;
            return (
              <li key={i} className={`paso ${p.tipo}`}>
                <header>
                  <span className="numero-paso">{i + 1}</span>
                  <strong>{TIPOS_PASO[p.tipo]}</strong>
                  <span className="acciones-paso">
                    <button type="button" className="enlace" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir paso ${i + 1}`}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className="enlace"
                      onClick={() => mover(i, 1)}
                      disabled={i === d.pasos.length - 1}
                      aria-label={`Bajar paso ${i + 1}`}
                    >
                      ↓
                    </button>
                    <button type="button" className="enlace" onClick={() => quitar(i)} aria-label={`Quitar paso ${i + 1}`}>
                      Quitar
                    </button>
                  </span>
                </header>

                {p.tipo === 'ESPERAR' && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${pid}-cantidad`}>Cantidad</label>
                      <input
                        id={`${pid}-cantidad`}
                        type="number"
                        min={1}
                        max={365}
                        value={p.cantidad}
                        onChange={(e) => cambiarPaso(i, { cantidad: Math.max(1, Math.floor(Number(e.target.value) || 1)) })}
                      />
                    </div>
                    <div className="campo">
                      <label htmlFor={`${pid}-unidad`}>Unidad</label>
                      <select id={`${pid}-unidad`} value={p.unidad} onChange={(e) => cambiarPaso(i, { unidad: e.target.value })}>
                        <option value="MINUTOS">minutos</option>
                        <option value="HORAS">horas</option>
                        <option value="DIAS">días</option>
                      </select>
                    </div>
                  </div>
                )}

                {p.tipo === 'ESPERAR_CITA' && (
                  <>
                  <div className="pareja tres">
                    <div className="campo">
                      <label htmlFor={`${pid}-cantidad`}>Cantidad</label>
                      <input
                        id={`${pid}-cantidad`}
                        type="number"
                        min={0}
                        max={365}
                        value={p.cantidad}
                        onChange={(e) => cambiarPaso(i, { cantidad: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                      />
                    </div>
                    <div className="campo">
                      <label htmlFor={`${pid}-unidad`}>Unidad</label>
                      <select id={`${pid}-unidad`} value={p.unidad} onChange={(e) => cambiarPaso(i, { unidad: e.target.value })}>
                        <option value="MINUTOS">minutos</option>
                        <option value="HORAS">horas</option>
                        <option value="DIAS">días</option>
                      </select>
                    </div>
                    <div className="campo">
                      <label htmlFor={`${pid}-momento`}>Momento</label>
                      <select id={`${pid}-momento`} value={p.momento} onChange={(e) => cambiarPaso(i, { momento: e.target.value })}>
                        <option value="ANTES">antes de la cita</option>
                        <option value="DESPUES">después de la cita</option>
                      </select>
                    </div>
                  </div>
                  <span className="ayuda">Si la cita se cancela, se detiene. Si se mueve, espera la nueva hora.</span>
                  </>
                )}

                {p.tipo === 'ENVIAR_MENSAJE' && (
                  <>
                    <div className="campo">
                      <label htmlFor={`${pid}-canal`}>Canal</label>
                      {opciones.canales.length ? (
                        selectCanal(`${pid}-canal`, p.canalId, (v) => cambiarPaso(i, { canalId: v }))
                      ) : (
                        <span className="ayuda">No hay canales activos: configúralos en Configuración → Canales.</span>
                      )}
                    </div>
                    {opciones.canales.find((c) => c.id === p.canalId)?.tipo === 'CORREO' && (
                      <div className="campo">
                        <label htmlFor={`${pid}-asunto`}>Asunto</label>
                        <input id={`${pid}-asunto`} value={p.asunto} onChange={(e) => cambiarPaso(i, { asunto: e.target.value })} />
                      </div>
                    )}
                    <div className="campo">
                      <label htmlFor={`${pid}-texto`}>Mensaje</label>
                      <textarea id={`${pid}-texto`} rows={3} value={p.texto} onChange={(e) => cambiarPaso(i, { texto: e.target.value })} />
                    </div>
                    {opciones.canales.find((c) => c.id === p.canalId)?.tipo === 'WHATSAPP' && (
                      <div className="pareja">
                        <div className="campo">
                          <label htmlFor={`${pid}-plantilla`}>Plantilla (si pasaron 24 h)</label>
                          <input
                            id={`${pid}-plantilla`}
                            value={p.plantilla}
                            onChange={(e) => cambiarPaso(i, { plantilla: e.target.value })}
                            placeholder="seguimiento_cliente"
                          />
                        </div>
                        <div className="campo">
                          <label htmlFor={`${pid}-idioma`}>Idioma</label>
                          <input id={`${pid}-idioma`} value={p.idioma} onChange={(e) => cambiarPaso(i, { idioma: e.target.value })} />
                        </div>
                      </div>
                    )}
                  </>
                )}

                {p.tipo === 'CONDICION' && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${pid}-si`}>Seguir solo si el contacto…</label>
                      <select id={`${pid}-si`} value={p.si} onChange={(e) => cambiarPaso(i, { si: e.target.value })}>
                        {(Object.keys(CONDICIONES) as (keyof typeof CONDICIONES)[]).map((k) => (
                          <option key={k} value={k}>
                            {CONDICIONES[k]}
                          </option>
                        ))}
                      </select>
                      <span className="ayuda">Si no se cumple, se detiene para ese contacto.</span>
                    </div>
                    {(p.si === 'TIENE_ETIQUETA' || p.si === 'NO_TIENE_ETIQUETA') && (
                      <div className="campo">
                        <label htmlFor={`${pid}-etiqueta`}>Etiqueta</label>
                        <input id={`${pid}-etiqueta`} value={p.etiqueta} onChange={(e) => cambiarPaso(i, { etiqueta: e.target.value })} />
                      </div>
                    )}
                  </div>
                )}

                {p.tipo === 'CREAR_TAREA' && (
                  <>
                    <div className="campo">
                      <label htmlFor={`${pid}-titulo`}>Tarea</label>
                      <input id={`${pid}-titulo`} value={p.titulo} onChange={(e) => cambiarPaso(i, { titulo: e.target.value })} />
                    </div>
                    <div className="pareja">
                      <div className="campo">
                        <label htmlFor={`${pid}-vence`}>Vence en (días)</label>
                        <input
                          id={`${pid}-vence`}
                          type="number"
                          min={0}
                          max={365}
                          value={p.venceEnDias}
                          onChange={(e) => cambiarPaso(i, { venceEnDias: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                        />
                        <span className="ayuda">0 = hoy, al final del día.</span>
                      </div>
                      <div className="campo">
                        <label htmlFor={`${pid}-asignar`}>Para</label>
                        <select id={`${pid}-asignar`} value={p.asignarA} onChange={(e) => cambiarPaso(i, { asignarA: e.target.value })}>
                          <option value="RESPONSABLE">El responsable del contacto</option>
                          {opciones.personas.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.nombre}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {p.tipo === 'ASIGNAR' && (
                  <>
                    <div className="campo">
                      <label htmlFor={`${pid}-modo`}>Cómo</label>
                      <select id={`${pid}-modo`} value={p.modo} onChange={(e) => cambiarPaso(i, { modo: e.target.value })}>
                        <option value="REPARTIR">Repartir: a quien tenga menos contactos</option>
                        <option value="FIJO">Siempre a la primera persona marcada</option>
                      </select>
                    </div>
                    <fieldset className="personas">
                      <legend>Entre</legend>
                      {opciones.personas.map((x) => (
                        <label key={x.id} className="casilla-texto">
                          <input
                            type="checkbox"
                            checked={p.personas.includes(x.id)}
                            onChange={(e) =>
                              cambiarPaso(i, {
                                personas: e.target.checked ? [...p.personas, x.id] : p.personas.filter((y) => y !== x.id),
                              })
                            }
                          />
                          {x.nombre}
                        </label>
                      ))}
                    </fieldset>
                    <label className="casilla-texto">
                      <input
                        type="checkbox"
                        checked={p.soloSiSinResponsable}
                        onChange={(e) => cambiarPaso(i, { soloSiSinResponsable: e.target.checked })}
                      />
                      Solo si todavía no tiene responsable
                    </label>
                  </>
                )}

                {p.tipo === 'ETIQUETA' && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${pid}-accion`}>Acción</label>
                      <select id={`${pid}-accion`} value={p.accion} onChange={(e) => cambiarPaso(i, { accion: e.target.value })}>
                        <option value="AGREGAR">Agregar</option>
                        <option value="QUITAR">Quitar</option>
                      </select>
                    </div>
                    <div className="campo">
                      <label htmlFor={`${pid}-etiqueta`}>Etiqueta</label>
                      <input id={`${pid}-etiqueta`} value={p.etiqueta} onChange={(e) => cambiarPaso(i, { etiqueta: e.target.value })} />
                    </div>
                  </div>
                )}

                {(p.tipo === 'MOVER_OPORTUNIDAD' || p.tipo === 'CREAR_OPORTUNIDAD') && (
                  <div className="pareja">
                    <div className="campo">
                      <label htmlFor={`${pid}-etapa`}>{p.tipo === 'MOVER_OPORTUNIDAD' ? 'A la etapa' : 'En la etapa'}</label>
                      {selectEtapa(`${pid}-etapa`, p.etapaId, (v) => cambiarPaso(i, { etapaId: v }))}
                      {p.tipo === 'MOVER_OPORTUNIDAD' && (
                        <span className="ayuda">Mueve la oportunidad que disparó la automatización o la que creó un paso anterior.</span>
                      )}
                    </div>
                    {p.tipo === 'CREAR_OPORTUNIDAD' && (
                      <div className="campo">
                        <label htmlFor={`${pid}-titulo`}>Título</label>
                        <input id={`${pid}-titulo`} value={p.titulo} onChange={(e) => cambiarPaso(i, { titulo: e.target.value })} />
                      </div>
                    )}
                  </div>
                )}

                {p.tipo === 'NOTA' && (
                  <div className="campo">
                    <label htmlFor={`${pid}-nota`}>Nota</label>
                    <textarea id={`${pid}-nota`} rows={2} value={p.texto} onChange={(e) => cambiarPaso(i, { texto: e.target.value })} />
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        <div className="agregar-paso">
          <label htmlFor="nuevo-paso" className="oculto">
            Tipo de paso
          </label>
          <select id="nuevo-paso" value={nuevoTipo} onChange={(e) => setNuevoTipo(e.target.value as TipoPaso)}>
            {(Object.keys(TIPOS_PASO) as TipoPaso[]).map((k) => (
              <option key={k} value={k}>
                {TIPOS_PASO[k]}
              </option>
            ))}
          </select>
          <button type="button" className="secundario" onClick={() => cambiar({ pasos: [...d.pasos, pasoNuevo(nuevoTipo, opciones)] })}>
            Agregar paso
          </button>
        </div>
        <p className="ayuda">
          En mensajes, tareas y notas puedes usar {VARIABLES.map((v) => `{{${v}}}`).join(', ')}
          {d.disparador === 'CITA_AGENDADA' && <>, y de la cita {VARIABLES_CITA.map((v) => `{{${v}}}`).join(', ')}</>}.
        </p>
      </section>
    </Formulario>
  );
}
