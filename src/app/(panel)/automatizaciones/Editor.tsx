'use client';
import { useEffect, useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import {
  CONDICIONES,
  DISPARADORES,
  DISPARADOR_DE_MODULO,
  OPERADORES,
  TIPOS_PASO,
  VARIABLES,
  VARIABLES_CITA,
  type Condicion,
  type Definicion,
  type Disparador,
  type Operador,
  type Paso,
  type TipoCondicion,
  type TipoPaso,
} from '@/automatizaciones/reglas.ts';

interface Opciones {
  canales: { id: string; nombre: string; tipo: string }[];
  etapas: { id: string; nombre: string }[];
  personas: { id: string; nombre: string }[];
  formularios: { id: string; nombre: string }[];
  encuestas: { id: string; nombre: string }[];
  calendarios: { id: string; nombre: string }[];
  productosSeguro: { id: string; nombre: string }[];
  camposContacto: { clave: string; etiqueta: string; tipo: string; opciones: string[] }[];
  secretoWebhook: string;
  plantillasCorreo: { id: string; nombre: string; asunto: string }[];
  modulos: string[];
}

type Accion = (previo: Estado, datos: FormData) => Promise<Estado>;
type Cambiar = (parcial: Record<string, unknown>) => void;

const CONDICION_VACIA: Condicion = { si: 'TIENE_CORREO', etiqueta: '', valor: '', campo: '', operador: 'IGUAL' };

/** Un paso nuevo con valores razonables para empezar. */
function pasoNuevo(tipo: TipoPaso, o: Opciones): Paso {
  switch (tipo) {
    case 'ESPERAR':
      return { tipo, cantidad: 1, unidad: 'DIAS' };
    case 'ESPERAR_CITA':
      return { tipo, cantidad: 1, unidad: 'DIAS', momento: 'ANTES' };
    case 'ENVIAR_MENSAJE':
      return { tipo, canalId: o.canales[0]?.id ?? '', texto: '', asunto: '', plantilla: '', idioma: 'es', plantillaCorreoId: '' };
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
    case 'PEDIR_RESENA':
      return { tipo, canalId: o.canales[0]?.id ?? '', texto: '', plantilla: '', idioma: 'es' };
    case 'CONDICION':
      return { tipo, ...CONDICION_VACIA, si: 'NO_RESPONDIO' };
    case 'SI':
      return { tipo, ...CONDICION_VACIA, entonces: [], siNo: [] };
    case 'TERMINAR':
      return { tipo };
    case 'WEBHOOK':
      return { tipo, url: '' };
  }
}

/** Valores de arranque del filtro al cambiar de disparador (los números deben ser números). */
function filtroInicial(d: Disparador, o: Opciones): Record<string, unknown> {
  if (d === 'FECHA_CONTACTO') {
    return { campo: o.camposContacto.find((c) => c.tipo === 'FECHA')?.clave ?? '', momento: 'DIA', dias: 0, anual: true, hora: 9 };
  }
  if (d === 'SIN_ACTIVIDAD') return { dias: 30 };
  if (d === 'OPORTUNIDAD_ESTANCADA') return { dias: 7, etapaId: '' };
  if (d === 'ETIQUETA_AGREGADA') return { etiqueta: '' };
  if (d === 'PAGO_RECIBIDO') return { soloCompleto: true };
  if (d === 'RESENA_RECIBIDA') return { desde: 1, hasta: 5 };
  if (d === 'ENCUESTA_RESPONDIDA') return { encuestaId: '', desde: null, hasta: null };
  return {};
}

const entero = (v: string, min: number, max: number) => Math.min(max, Math.max(min, Math.floor(Number(v) || 0)));

export function Editor({ inicial, opciones, accion }: { inicial: Definicion; opciones: Opciones; accion: Accion }) {
  const [d, setD] = useState<Definicion>(inicial);
  const f = d.filtro as Record<string, string | number | boolean | undefined>;
  const [origen, setOrigen] = useState('');
  useEffect(() => setOrigen(window.location.origin), []);

  const cambiar = (parcial: Partial<Definicion>) => setD((x) => ({ ...x, ...parcial }));
  const cambiarFiltro = (parcial: Record<string, unknown>) => setD((x) => ({ ...x, filtro: { ...x.filtro, ...parcial } }));
  const camposFecha = opciones.camposContacto.filter((c) => c.tipo === 'FECHA');
  const porTiempo = d.disparador === 'FECHA_CONTACTO' || d.disparador === 'SIN_ACTIVIDAD' || d.disparador === 'OPORTUNIDAD_ESTANCADA';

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
            onChange={(e) => {
              const nuevo = e.target.value as Disparador;
              cambiar({ disparador: nuevo, filtro: filtroInicial(nuevo, opciones) });
            }}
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
            <input id="a-origen" value={String(f.origen ?? '')} onChange={(e) => cambiarFiltro({ origen: e.target.value })} placeholder="WhatsApp, Facebook, feria…" />
          </div>
        )}
        {d.disparador === 'MENSAJE_RECIBIDO' && (
          <>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="a-canal">Por el canal</label>
                <SelectCanal id="a-canal" valor={String(f.canalId ?? '')} alCambiar={(v) => cambiarFiltro({ canalId: v })} canales={opciones.canales} vacio="Cualquier canal" />
              </div>
              <div className="campo">
                <label htmlFor="a-contiene">Si contiene alguna palabra (opcional)</label>
                <input id="a-contiene" value={String(f.contiene ?? '')} onChange={(e) => cambiarFiltro({ contiene: e.target.value })} placeholder="precio, cotizar, información" />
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
            <SelectEtapa id="a-etapa" valor={String(f.etapaId ?? '')} alCambiar={(v) => cambiarFiltro({ etapaId: v })} etapas={opciones.etapas} />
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
        {d.disparador === 'ETIQUETA_AGREGADA' && (
          <div className="campo">
            <label htmlFor="a-etiqueta">Etiqueta</label>
            <input id="a-etiqueta" value={String(f.etiqueta ?? '')} onChange={(e) => cambiarFiltro({ etiqueta: e.target.value })} placeholder="interesado" />
            <span className="ayuda">Cuando una persona (también en lote), un webhook, otra automatización o una importación con automatizaciones se la pone.</span>
          </div>
        )}
        {d.disparador === 'PAGO_RECIBIDO' && (
          <div className="campo">
            <label className="casilla-texto">
              <input type="checkbox" checked={f.soloCompleto !== false} onChange={(e) => cambiarFiltro({ soloCompleto: e.target.checked })} /> Solo cuando el cobro
              queda pagado del todo (no con cada abono)
            </label>
            <span className="ayuda">Pagos en línea (Stripe, PayPhone) y los que alguien registra a mano. Si el cobro está ligado a una oportunidad, los pasos de oportunidad la usan.</span>
          </div>
        )}
        {d.disparador === 'COBRO_VENCIDO' && (
          <span className="ayuda">Apenas termina el día de vencimiento de un cobro que sigue sin pagarse del todo (una vez por cobro). Sirve para crear una tarea de seguimiento o avisar al responsable.</span>
        )}
        {d.disparador === 'IA_PASA_A_PERSONA' && (
          <span className="ayuda">Cuando el asistente de IA deja una conversación para el equipo (el cliente pidió una persona, se quejó, quiere comprar…). Útil para crear una tarea o avisar al responsable.</span>
        )}
        {d.disparador === 'ENCUESTA_RESPONDIDA' && (
          <>
            <div className="campo">
              <label htmlFor="a-encuesta">Encuesta</label>
              <select id="a-encuesta" value={String(f.encuestaId ?? '')} onChange={(e) => cambiarFiltro({ encuestaId: e.target.value })}>
                <option value="">Cualquier encuesta</option>
                {opciones.encuestas.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.nombre}
                  </option>
                ))}
              </select>
            </div>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="a-pdesde">Puntaje desde</label>
                <input id="a-pdesde" type="number" value={f.desde === null || f.desde === undefined ? '' : Number(f.desde)} onChange={(e) => cambiarFiltro({ desde: e.target.value === '' ? null : Math.trunc(Number(e.target.value)) })} placeholder="sin mínimo" />
              </div>
              <div className="campo">
                <label htmlFor="a-phasta">Puntaje hasta</label>
                <input id="a-phasta" type="number" value={f.hasta === null || f.hasta === undefined ? '' : Number(f.hasta)} onChange={(e) => cambiarFiltro({ hasta: e.target.value === '' ? null : Math.trunc(Number(e.target.value)) })} placeholder="sin máximo" />
              </div>
            </div>
            <span className="ayuda">Solo corre si la encuesta pide los datos de la persona (así hay un contacto). Por ejemplo, desde 40 para avisar de un prospecto caliente.</span>
          </>
        )}
        {d.disparador === 'RESENA_RECIBIDA' && (
          <>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="a-desde">Desde</label>
                <select id="a-desde" value={Number(f.desde ?? 1)} onChange={(e) => cambiarFiltro({ desde: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} estrella{n === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="a-hasta">Hasta</label>
                <select id="a-hasta" value={Number(f.hasta ?? 5)} onChange={(e) => cambiarFiltro({ hasta: Number(e.target.value) })}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} estrella{n === 1 ? '' : 's'}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <span className="ayuda">Cuando el cliente elige sus estrellas en el enlace de reseña. Por ejemplo, de 1 a 3 para avisar al jefe; de 5 a 5 para agradecer.</span>
          </>
        )}
        {d.disparador === 'CONTRATO_FIRMADO' && (
          <span className="ayuda">Cuando el cliente firma un contrato en su enlace. Si el contrato está ligado a una oportunidad, los pasos de oportunidad la usan (por ejemplo, moverla a «Ganado»).</span>
        )}
        {d.disparador === 'COTIZACION_ACEPTADA' && (
          <span className="ayuda">Cuando el cliente toca «Acepto» en el enlace de la cotización. Útil para crear la tarea de seguimiento o mover la oportunidad.</span>
        )}
        {d.disparador === 'FECHA_CONTACTO' &&
          (camposFecha.length ? (
            <>
              <div className="pareja">
                <div className="campo">
                  <label htmlFor="a-campo-fecha">Fecha</label>
                  <select id="a-campo-fecha" value={String(f.campo ?? '')} onChange={(e) => cambiarFiltro({ campo: e.target.value })}>
                    {camposFecha.map((c) => (
                      <option key={c.clave} value={c.clave}>
                        {c.etiqueta}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="campo">
                  <label htmlFor="a-momento">Cuándo</label>
                  <select id="a-momento" value={String(f.momento ?? 'DIA')} onChange={(e) => cambiarFiltro({ momento: e.target.value })}>
                    <option value="ANTES">Días antes</option>
                    <option value="DIA">El mismo día</option>
                    <option value="DESPUES">Días después</option>
                  </select>
                </div>
              </div>
              <div className="pareja">
                {f.momento !== 'DIA' && (
                  <div className="campo">
                    <label htmlFor="a-dias">Días</label>
                    <input id="a-dias" type="number" min={0} max={365} value={Number(f.dias ?? 0)} onChange={(e) => cambiarFiltro({ dias: entero(e.target.value, 0, 365) })} />
                  </div>
                )}
                <div className="campo">
                  <label htmlFor="a-hora">A las</label>
                  <select id="a-hora" value={Number(f.hora ?? 9)} onChange={(e) => cambiarFiltro({ hora: Number(e.target.value) })}>
                    {Array.from({ length: 24 }, (_, h) => (
                      <option key={h} value={h}>
                        {String(h).padStart(2, '0')}:00
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="casilla-texto">
                <input type="checkbox" checked={f.anual !== false} onChange={(e) => cambiarFiltro({ anual: e.target.checked })} />
                Cada año (cumpleaños, aniversario). Sin marcar: solo en esa fecha exacta (un vencimiento).
              </label>
            </>
          ) : (
            <p className="nota">Primero crea un campo de contacto de tipo fecha (por ejemplo, «Cumpleaños») en Configuración → Campos.</p>
          ))}
        {d.disparador === 'SIN_ACTIVIDAD' && (
          <div className="campo">
            <label htmlFor="a-dias-sin">Días sin actividad</label>
            <input id="a-dias-sin" type="number" min={1} max={365} value={Number(f.dias ?? 30)} onChange={(e) => cambiarFiltro({ dias: entero(e.target.value, 1, 365) })} />
            <span className="ayuda">Actividad es un mensaje (enviado o recibido), una nota, llamada, reunión o tarea.</span>
          </div>
        )}
        {d.disparador === 'OPORTUNIDAD_ESTANCADA' && (
          <div className="pareja">
            <div className="campo">
              <label htmlFor="a-dias-op">Días en la misma etapa</label>
              <input id="a-dias-op" type="number" min={1} max={365} value={Number(f.dias ?? 7)} onChange={(e) => cambiarFiltro({ dias: entero(e.target.value, 1, 365) })} />
            </div>
            <div className="campo">
              <label htmlFor="a-etapa-op">Etapa</label>
              <select id="a-etapa-op" value={String(f.etapaId ?? '')} onChange={(e) => cambiarFiltro({ etapaId: e.target.value })}>
                <option value="">Cualquier etapa abierta</option>
                {opciones.etapas.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.nombre}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}
        {d.disparador === 'WEBHOOK_RECIBIDO' && (
          <div className="campo">
            <span className="etiqueta-grupo">Dirección para la otra app</span>
            {f.token ? (
              <>
                <code className="direccion-webhook">{`${origen}/api/webhooks/${f.token}`}</code>
                <span className="ayuda">
                  La otra app hace un POST con JSON: <code>{'{"nombre":"Ana","email":"ana@correo.com","telefono":"+593…","etiquetas":["feria"]}'}</code>. Si el
                  contacto existe (mismo correo o teléfono) se completa; si no, se crea. Funciona solo con la automatización activa. Trátala como una
                  contraseña.
                </span>
              </>
            ) : (
              <span className="ayuda">La dirección aparece al guardar.</span>
            )}
          </div>
        )}
        {porTiempo && <span className="ayuda">Se revisa cada 10 minutos.</span>}

        <label className="casilla-texto">
          <input type="checkbox" checked={d.unaVezPorContacto} onChange={(e) => cambiar({ unaVezPorContacto: e.target.checked })} />
          Un mismo contacto la recorre una sola vez
          {porTiempo && ' (desmárcalo para que se repita: cada año, cada vez que se enfríe…)'}
        </label>
      </section>

      <section className="bloque-automatizacion">
        <h3>Qué hace</h3>
        <ListaPasos pasos={d.pasos} setPasos={(pasos) => cambiar({ pasos })} opciones={opciones} prefijo="" disparador={d.disparador} />
        <p className="ayuda">
          En mensajes, tareas y notas puedes usar {VARIABLES.map((v) => `{{${v}}}`).join(', ')}
          {d.disparador === 'CITA_AGENDADA' && <>, y de la cita {VARIABLES_CITA.map((v) => `{{${v}}}`).join(', ')}</>}.
        </p>
      </section>
    </Formulario>
  );
}

function SelectCanal({ id, valor, alCambiar, canales, vacio }: { id: string; valor: string; alCambiar: (v: string) => void; canales: Opciones['canales']; vacio?: string }) {
  return (
    <select id={id} value={valor} onChange={(e) => alCambiar(e.target.value)}>
      {vacio !== undefined && <option value="">{vacio}</option>}
      {canales.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nombre}
        </option>
      ))}
    </select>
  );
}

function SelectEtapa({ id, valor, alCambiar, etapas }: { id: string; valor: string; alCambiar: (v: string) => void; etapas: Opciones['etapas'] }) {
  return (
    <select id={id} value={valor} onChange={(e) => alCambiar(e.target.value)}>
      <option value="">Elige una etapa</option>
      {etapas.map((e) => (
        <option key={e.id} value={e.id}>
          {e.nombre}
        </option>
      ))}
    </select>
  );
}

/** Una lista de pasos; se usa para la principal y para cada rama de un "Si… / si no". */
function ListaPasos({
  pasos,
  setPasos,
  opciones,
  prefijo,
  disparador,
}: {
  pasos: Paso[];
  setPasos: (p: Paso[]) => void;
  opciones: Opciones;
  prefijo: string;
  disparador: Disparador;
}) {
  const [nuevoTipo, setNuevoTipo] = useState<TipoPaso>('ENVIAR_MENSAJE');
  const cambiarPaso = (i: number, parcial: Record<string, unknown>) => setPasos(pasos.map((p, j) => (j === i ? ({ ...p, ...parcial } as Paso) : p)));
  const mover = (i: number, delta: number) => {
    const x = [...pasos];
    const [p] = x.splice(i, 1);
    x.splice(i + delta, 0, p);
    setPasos(x);
  };
  const enRama = prefijo !== '';

  return (
    <>
      {pasos.length > 0 ? (
        <ol className="pasos">
          {pasos.map((p, i) => {
            const pid = `${prefijo}paso-${i}`;
            return (
              <li key={i} className={`paso ${p.tipo}`}>
                <header>
                  <span className="numero-paso">{i + 1}</span>
                  <strong>{TIPOS_PASO[p.tipo]}</strong>
                  <span className="acciones-paso">
                    <button type="button" className="enlace" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir paso ${i + 1}`}>
                      ↑
                    </button>
                    <button type="button" className="enlace" onClick={() => mover(i, 1)} disabled={i === pasos.length - 1} aria-label={`Bajar paso ${i + 1}`}>
                      ↓
                    </button>
                    <button type="button" className="enlace" onClick={() => setPasos(pasos.filter((_, j) => j !== i))} aria-label={`Quitar paso ${i + 1}`}>
                      Quitar
                    </button>
                  </span>
                </header>
                <CuerpoPaso p={p} pid={pid} cambiar={(x) => cambiarPaso(i, x)} opciones={opciones} disparador={disparador} />
              </li>
            );
          })}
        </ol>
      ) : (
        enRama && <p className="ayuda">Sin pasos: sigue con lo que viene después.</p>
      )}

      <div className="agregar-paso">
        <label htmlFor={`${prefijo}nuevo-paso`} className="oculto">
          Tipo de paso
        </label>
        <select id={`${prefijo}nuevo-paso`} value={nuevoTipo} onChange={(e) => setNuevoTipo(e.target.value as TipoPaso)}>
          {(Object.keys(TIPOS_PASO) as TipoPaso[]).map((k) => (
            <option key={k} value={k}>
              {TIPOS_PASO[k]}
            </option>
          ))}
        </select>
        <button type="button" className="secundario" onClick={() => setPasos([...pasos, pasoNuevo(nuevoTipo, opciones)])}>
          {enRama ? 'Agregar paso aquí' : 'Agregar paso'}
        </button>
      </div>
    </>
  );
}

function CamposCondicion({ c, pid, cambiar, opciones }: { c: Condicion; pid: string; cambiar: Cambiar; opciones: Opciones }) {
  const campo = opciones.camposContacto.find((x) => x.clave === c.campo);
  const sinValor = c.operador === 'VACIO' || c.operador === 'NO_VACIO';
  return (
    <div className="pareja tres">
      <div className="campo">
        <label htmlFor={`${pid}-si`}>Si el contacto…</label>
        <select id={`${pid}-si`} value={c.si} onChange={(e) => cambiar({ si: e.target.value as TipoCondicion })}>
          {(Object.keys(CONDICIONES) as TipoCondicion[]).map((k) => (
            <option key={k} value={k}>
              {CONDICIONES[k]}
            </option>
          ))}
        </select>
      </div>
      {(c.si === 'TIENE_ETIQUETA' || c.si === 'NO_TIENE_ETIQUETA') && (
        <div className="campo">
          <label htmlFor={`${pid}-etiqueta`}>Etiqueta</label>
          <input id={`${pid}-etiqueta`} value={c.etiqueta} onChange={(e) => cambiar({ etiqueta: e.target.value })} />
        </div>
      )}
      {c.si === 'ORIGEN_CONTIENE' && (
        <div className="campo">
          <label htmlFor={`${pid}-valor`}>Origen</label>
          <input id={`${pid}-valor`} value={c.valor} onChange={(e) => cambiar({ valor: e.target.value })} placeholder="Facebook" />
        </div>
      )}
      {c.si === 'CAMPO' && (
        <>
          <div className="campo">
            <label htmlFor={`${pid}-campo`}>Campo</label>
            <select id={`${pid}-campo`} value={c.campo} onChange={(e) => cambiar({ campo: e.target.value, valor: '' })}>
              <option value="">Elige un campo</option>
              {opciones.camposContacto.map((x) => (
                <option key={x.clave} value={x.clave}>
                  {x.etiqueta}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`${pid}-operador`}>Que</label>
            <select id={`${pid}-operador`} value={c.operador} onChange={(e) => cambiar({ operador: e.target.value as Operador })}>
              {(Object.keys(OPERADORES) as Operador[]).map((k) => (
                <option key={k} value={k}>
                  {OPERADORES[k]}
                </option>
              ))}
            </select>
          </div>
          {!sinValor && (
            <div className="campo">
              <label htmlFor={`${pid}-valor`}>Valor</label>
              {campo && (campo.tipo === 'LISTA' || campo.tipo === 'MULTIPLE') ? (
                <select id={`${pid}-valor`} value={c.valor} onChange={(e) => cambiar({ valor: e.target.value })}>
                  <option value="">Elige</option>
                  {campo.opciones.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : campo?.tipo === 'SI_NO' ? (
                <select id={`${pid}-valor`} value={c.valor} onChange={(e) => cambiar({ valor: e.target.value })}>
                  <option value="">Elige</option>
                  <option value="si">Sí</option>
                  <option value="no">No</option>
                </select>
              ) : (
                <input
                  id={`${pid}-valor`}
                  type={campo?.tipo === 'FECHA' ? 'date' : campo?.tipo === 'NUMERO' || campo?.tipo === 'MONEDA' ? 'number' : 'text'}
                  value={c.valor}
                  onChange={(e) => cambiar({ valor: e.target.value })}
                />
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CuerpoPaso({ p, pid, cambiar, opciones, disparador }: { p: Paso; pid: string; cambiar: Cambiar; opciones: Opciones; disparador: Disparador }) {
  const tipoCanal = p.tipo === 'ENVIAR_MENSAJE' ? opciones.canales.find((c) => c.id === p.canalId)?.tipo : undefined;
  const [verSecreto, setVerSecreto] = useState(false);
  switch (p.tipo) {
    case 'ESPERAR':
      return (
        <div className="pareja">
          <div className="campo">
            <label htmlFor={`${pid}-cantidad`}>Cantidad</label>
            <input id={`${pid}-cantidad`} type="number" min={1} max={365} value={p.cantidad} onChange={(e) => cambiar({ cantidad: entero(e.target.value, 1, 365) })} />
          </div>
          <div className="campo">
            <label htmlFor={`${pid}-unidad`}>Unidad</label>
            <select id={`${pid}-unidad`} value={p.unidad} onChange={(e) => cambiar({ unidad: e.target.value })}>
              <option value="MINUTOS">minutos</option>
              <option value="HORAS">horas</option>
              <option value="DIAS">días</option>
            </select>
          </div>
        </div>
      );

    case 'ESPERAR_CITA':
      return (
        <>
          <div className="pareja tres">
            <div className="campo">
              <label htmlFor={`${pid}-cantidad`}>Cantidad</label>
              <input id={`${pid}-cantidad`} type="number" min={0} max={365} value={p.cantidad} onChange={(e) => cambiar({ cantidad: entero(e.target.value, 0, 365) })} />
            </div>
            <div className="campo">
              <label htmlFor={`${pid}-unidad`}>Unidad</label>
              <select id={`${pid}-unidad`} value={p.unidad} onChange={(e) => cambiar({ unidad: e.target.value })}>
                <option value="MINUTOS">minutos</option>
                <option value="HORAS">horas</option>
                <option value="DIAS">días</option>
              </select>
            </div>
            <div className="campo">
              <label htmlFor={`${pid}-momento`}>Momento</label>
              <select id={`${pid}-momento`} value={p.momento} onChange={(e) => cambiar({ momento: e.target.value })}>
                <option value="ANTES">antes de la cita</option>
                <option value="DESPUES">después de la cita</option>
              </select>
            </div>
          </div>
          <span className="ayuda">
            {disparador === 'CITA_AGENDADA' ? 'Si la cita se cancela, se detiene. Si se mueve, espera la nueva hora.' : 'Solo sirve si el disparador es «Se agenda una cita».'}
          </span>
        </>
      );

    case 'ENVIAR_MENSAJE':
      return (
        <>
          <div className="campo">
            <label htmlFor={`${pid}-canal`}>Canal</label>
            {opciones.canales.length ? (
              <SelectCanal id={`${pid}-canal`} valor={p.canalId} alCambiar={(v) => cambiar({ canalId: v })} canales={opciones.canales} />
            ) : (
              <span className="ayuda">No hay canales activos: configúralos en Configuración → Canales.</span>
            )}
          </div>
          {tipoCanal === 'CORREO' && (
            <div className="campo">
              <label htmlFor={`${pid}-diseno`}>Cómo se ve</label>
              <select id={`${pid}-diseno`} value={p.plantillaCorreoId} onChange={(e) => cambiar({ plantillaCorreoId: e.target.value })}>
                <option value="">Texto simple</option>
                {opciones.plantillasCorreo.map((x) => (
                  <option key={x.id} value={x.id}>
                    Con diseño: {x.nombre}
                  </option>
                ))}
              </select>
              {!opciones.plantillasCorreo.length && <span className="ayuda">Los correos con diseño se arman en Campañas → Correos con diseño.</span>}
            </div>
          )}
          {tipoCanal === 'CORREO' && (
            <div className="campo">
              <label htmlFor={`${pid}-asunto`}>Asunto</label>
              <input
                id={`${pid}-asunto`}
                value={p.asunto}
                placeholder={opciones.plantillasCorreo.find((x) => x.id === p.plantillaCorreoId)?.asunto || undefined}
                onChange={(e) => cambiar({ asunto: e.target.value })}
              />
            </div>
          )}
          {!(tipoCanal === 'CORREO' && p.plantillaCorreoId) && (
            <div className="campo">
              <label htmlFor={`${pid}-texto`}>Mensaje</label>
              <textarea id={`${pid}-texto`} rows={3} value={p.texto} onChange={(e) => cambiar({ texto: e.target.value })} />
            </div>
          )}
          {(tipoCanal === 'MESSENGER' || tipoCanal === 'INSTAGRAM') && (
            <span className="ayuda">
              Solo llega si el contacto escribió por este canal en las últimas 24 h (Meta no deja escribir primero). Úsalo con
              disparadores como «llega un mensaje».
            </span>
          )}
          {tipoCanal === 'WHATSAPP' && (
            <div className="pareja">
              <div className="campo">
                <label htmlFor={`${pid}-plantilla`}>Plantilla (si pasaron 24 h)</label>
                <input id={`${pid}-plantilla`} value={p.plantilla} onChange={(e) => cambiar({ plantilla: e.target.value })} placeholder="seguimiento_cliente" />
              </div>
              <div className="campo">
                <label htmlFor={`${pid}-idioma`}>Idioma</label>
                <input id={`${pid}-idioma`} value={p.idioma} onChange={(e) => cambiar({ idioma: e.target.value })} />
              </div>
            </div>
          )}
        </>
      );

    case 'CONDICION':
      return (
        <>
          <CamposCondicion c={p} pid={pid} cambiar={cambiar} opciones={opciones} />
          <span className="ayuda">Si no se cumple, se detiene para ese contacto. Para hacer otra cosa en ese caso, usa «Si… / si no».</span>
        </>
      );

    case 'SI':
      return (
        <>
          <CamposCondicion c={p} pid={pid} cambiar={cambiar} opciones={opciones} />
          <div className="ramas">
            <div className="rama rama-si">
              <h4>Si se cumple</h4>
              <ListaPasos pasos={p.entonces} setPasos={(x) => cambiar({ entonces: x })} opciones={opciones} prefijo={`${pid}-si-`} disparador={disparador} />
            </div>
            <div className="rama rama-no">
              <h4>Si no</h4>
              <ListaPasos pasos={p.siNo} setPasos={(x) => cambiar({ siNo: x })} opciones={opciones} prefijo={`${pid}-no-`} disparador={disparador} />
            </div>
          </div>
          <span className="ayuda">Al terminar la rama, sigue con el paso que viene después de este (salvo que la rama diga «Terminar aquí»).</span>
        </>
      );

    case 'CREAR_TAREA':
      return (
        <>
          <div className="campo">
            <label htmlFor={`${pid}-titulo`}>Tarea</label>
            <input id={`${pid}-titulo`} value={p.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} />
          </div>
          <div className="pareja">
            <div className="campo">
              <label htmlFor={`${pid}-vence`}>Vence en (días)</label>
              <input id={`${pid}-vence`} type="number" min={0} max={365} value={p.venceEnDias} onChange={(e) => cambiar({ venceEnDias: entero(e.target.value, 0, 365) })} />
              <span className="ayuda">0 = hoy, al final del día.</span>
            </div>
            <div className="campo">
              <label htmlFor={`${pid}-asignar`}>Para</label>
              <select id={`${pid}-asignar`} value={p.asignarA} onChange={(e) => cambiar({ asignarA: e.target.value })}>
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
      );

    case 'ASIGNAR':
      return (
        <>
          <div className="campo">
            <label htmlFor={`${pid}-modo`}>Cómo</label>
            <select id={`${pid}-modo`} value={p.modo} onChange={(e) => cambiar({ modo: e.target.value })}>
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
                  onChange={(e) => cambiar({ personas: e.target.checked ? [...p.personas, x.id] : p.personas.filter((y) => y !== x.id) })}
                />
                {x.nombre}
              </label>
            ))}
          </fieldset>
          <label className="casilla-texto">
            <input type="checkbox" checked={p.soloSiSinResponsable} onChange={(e) => cambiar({ soloSiSinResponsable: e.target.checked })} />
            Solo si todavía no tiene responsable
          </label>
        </>
      );

    case 'ETIQUETA':
      return (
        <div className="pareja">
          <div className="campo">
            <label htmlFor={`${pid}-accion`}>Acción</label>
            <select id={`${pid}-accion`} value={p.accion} onChange={(e) => cambiar({ accion: e.target.value })}>
              <option value="AGREGAR">Agregar</option>
              <option value="QUITAR">Quitar</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor={`${pid}-etiqueta`}>Etiqueta</label>
            <input id={`${pid}-etiqueta`} value={p.etiqueta} onChange={(e) => cambiar({ etiqueta: e.target.value })} />
          </div>
        </div>
      );

    case 'MOVER_OPORTUNIDAD':
    case 'CREAR_OPORTUNIDAD':
      return (
        <div className="pareja">
          <div className="campo">
            <label htmlFor={`${pid}-etapa`}>{p.tipo === 'MOVER_OPORTUNIDAD' ? 'A la etapa' : 'En la etapa'}</label>
            <SelectEtapa id={`${pid}-etapa`} valor={p.etapaId} alCambiar={(v) => cambiar({ etapaId: v })} etapas={opciones.etapas} />
            {p.tipo === 'MOVER_OPORTUNIDAD' && <span className="ayuda">Mueve la oportunidad que disparó la automatización o la que creó un paso anterior.</span>}
          </div>
          {p.tipo === 'CREAR_OPORTUNIDAD' && (
            <div className="campo">
              <label htmlFor={`${pid}-titulo`}>Título</label>
              <input id={`${pid}-titulo`} value={p.titulo} onChange={(e) => cambiar({ titulo: e.target.value })} />
            </div>
          )}
        </div>
      );

    case 'NOTA':
      return (
        <div className="campo">
          <label htmlFor={`${pid}-nota`}>Nota</label>
          <textarea id={`${pid}-nota`} rows={2} value={p.texto} onChange={(e) => cambiar({ texto: e.target.value })} />
        </div>
      );

    case 'PEDIR_RESENA':
      return (
        <>
          <div className="campo">
            <label htmlFor={`${pid}-canal`}>Por</label>
            {opciones.canales.length ? (
              <SelectCanal id={`${pid}-canal`} valor={p.canalId} alCambiar={(v) => cambiar({ canalId: v })} canales={opciones.canales} />
            ) : (
              <span className="ayuda">No hay canales activos: configúralos en Configuración → Canales.</span>
            )}
          </div>
          <div className="campo">
            <label htmlFor={`${pid}-texto`}>Mensaje (opcional)</label>
            <textarea id={`${pid}-texto`} rows={3} value={p.texto} placeholder="Vacío: el mensaje de Reseñas → Configuración" onChange={(e) => cambiar({ texto: e.target.value })} />
            <span className="ayuda">Usa {'{{enlace_resena}}'} donde va el enlace (si no está, se agrega al final). No se le vuelve a pedir antes de los días que pongas en Reseñas → Configuración.</span>
          </div>
          {opciones.canales.find((c) => c.id === p.canalId)?.tipo === 'WHATSAPP' && (
            <div className="pareja">
              <div className="campo">
                <label htmlFor={`${pid}-plantilla`}>Plantilla (si pasaron 24 h)</label>
                <input id={`${pid}-plantilla`} value={p.plantilla} onChange={(e) => cambiar({ plantilla: e.target.value })} placeholder="pedir_resena" />
                <span className="ayuda">Con {'{{1}}'} el nombre y {'{{2}}'} el enlace.</span>
              </div>
              <div className="campo">
                <label htmlFor={`${pid}-idioma`}>Idioma</label>
                <input id={`${pid}-idioma`} value={p.idioma} onChange={(e) => cambiar({ idioma: e.target.value })} />
              </div>
            </div>
          )}
        </>
      );

    case 'WEBHOOK':
      return (
        <div className="campo">
          <label htmlFor={`${pid}-url`}>Dirección (URL) de la otra app</label>
          <input id={`${pid}-url`} type="url" value={p.url} onChange={(e) => cambiar({ url: e.target.value })} placeholder="https://hooks.zapier.com/…" />
          <span className="ayuda">
            Se manda un POST con los datos del contacto en JSON (sin los campos sensibles). Cada envío lleva la cabecera <code>X-Olu-Firma</code>: HMAC-SHA256
            del cuerpo con tu secreto{' '}
            {verSecreto ? (
              <code>{opciones.secretoWebhook}</code>
            ) : (
              <button type="button" className="enlace" onClick={() => setVerSecreto(true)}>
                (ver secreto)
              </button>
            )}
            .
          </span>
        </div>
      );

    case 'TERMINAR':
      return <span className="ayuda">Aquí termina la automatización para este contacto.</span>;
  }
}
