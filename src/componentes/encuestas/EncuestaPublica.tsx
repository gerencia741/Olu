'use client';
import { startTransition, useActionState, useState } from 'react';
import type { EncuestaPublica as Datos } from '@/lib/datos/encuestas.ts';
import { siguiente, type Valor } from '@/encuestas/reglas.ts';
import { CAMPO_TRAMPA } from '@/captura/reglas.ts';
import { responderEncuesta } from '@/app/e/acciones.ts';

const DATOS = -2;

/** Una pregunta por paso. Los saltos se calculan aquí y el servidor los vuelve a revisar. */
export function EncuestaPublica({ e, ficha }: { e: Datos; ficha: string }) {
  const [estado, enviar, pendiente] = useActionState(responderEncuesta.bind(null, e.empresaSlug, e.slug), {});
  const [empezo, setEmpezo] = useState(!e.descripcion);
  const [paso, setPaso] = useState(0);
  const [atras, setAtras] = useState<number[]>([]);
  const [resp, setResp] = useState<Record<string, Valor>>({});
  const [aviso, setAviso] = useState('');

  const p = paso >= 0 ? e.preguntas[paso] : undefined;
  const valor = p ? resp[p.id] : undefined;
  const fijar = (v: Valor | undefined) => {
    if (!p) return;
    setAviso('');
    setResp((r) => {
      const x = { ...r };
      if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete x[p.id];
      else x[p.id] = v;
      return x;
    });
  };

  const mandar = (extra?: FormData, r: Record<string, Valor> = resp) => {
    // Solo viajan las respuestas del camino que tomó (por si volvió atrás y cambió de rama).
    const camino = [...atras, paso].filter((i) => i >= 0).map((i) => e.preguntas[i].id);
    const datos = extra ?? new FormData();
    datos.set('ficha', ficha);
    datos.set('respuestas', JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => camino.includes(k)))));
    startTransition(() => enviar(datos));
  };

  const avanzar = (v: Valor | undefined = valor) => {
    if (!p) return;
    if (p.obligatoria && (v === undefined || v === '' || (Array.isArray(v) && !v.length))) {
      setAviso('Responde esta pregunta para seguir.');
      return;
    }
    const s = siguiente(e.preguntas, paso, v);
    if (s === -1 && !e.pedirDatos) {
      const r = { ...resp };
      if (v === undefined || v === '' || (Array.isArray(v) && !v.length)) delete r[p.id];
      else r[p.id] = v;
      mandar(undefined, r);
      return;
    }
    setAtras((a) => [...a, paso]);
    setPaso(s === -1 ? DATOS : s);
  };

  const volver = () => {
    const a = [...atras];
    const anterior = a.pop();
    if (anterior === undefined) return;
    setAtras(a);
    setPaso(anterior);
    setAviso('');
  };

  if (estado.ok) {
    return (
      <div className="gracias encuesta-fin" role="status">
        {estado.resultado ? (
          <>
            <h2>{estado.resultado.titulo}</h2>
            {estado.resultado.texto && <p>{estado.resultado.texto}</p>}
          </>
        ) : null}
        <p>{estado.ok}</p>
      </div>
    );
  }

  if (!empezo) {
    return (
      <div className="encuesta">
        <h2>{e.titulo}</h2>
        <p className="intro">{e.descripcion}</p>
        <button type="button" onClick={() => setEmpezo(true)}>
          Empezar
        </button>
      </div>
    );
  }

  const hechas = atras.length;
  const total = Math.max(hechas + (paso === DATOS ? 1 : e.preguntas.length - paso) + (e.pedirDatos && paso !== DATOS ? 1 : 0), 1);

  return (
    <div className="encuesta">
      <div className="progreso-encuesta" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((hechas / total) * 100)} aria-label="Avance">
        <span style={{ width: `${(hechas / total) * 100}%` }} />
      </div>
      {estado.error && (
        <p className="error" role="alert">
          {estado.error}
        </p>
      )}

      {p && (
        <form
          onSubmit={(ev) => {
            ev.preventDefault();
            avanzar();
          }}
        >
          <fieldset className="pregunta-encuesta">
            <legend>
              <h2>{p.titulo}</h2>
              {!p.obligatoria && <span className="tenue"> (opcional)</span>}
            </legend>
            {p.ayuda && <p className="intro">{p.ayuda}</p>}

            {(p.tipo === 'OPCION' || p.tipo === 'SI_NO') && (
              <div className="opciones-encuesta">
                {p.opciones.map((o) => (
                  <button
                    key={o.texto}
                    type="button"
                    className={`opcion-encuesta ${valor === o.texto ? 'elegida' : ''}`}
                    aria-pressed={valor === o.texto}
                    onClick={() => {
                      fijar(o.texto);
                      avanzar(o.texto);
                    }}
                  >
                    {o.texto}
                  </button>
                ))}
              </div>
            )}

            {p.tipo === 'VARIAS' && (
              <div className="opciones-encuesta">
                {p.opciones.map((o) => {
                  const lista = Array.isArray(valor) ? valor : [];
                  const marcada = lista.includes(o.texto);
                  return (
                    <label key={o.texto} className={`opcion-encuesta ${marcada ? 'elegida' : ''}`}>
                      <input type="checkbox" checked={marcada} onChange={() => fijar(marcada ? lista.filter((x) => x !== o.texto) : [...lista, o.texto])} /> {o.texto}
                    </label>
                  );
                })}
              </div>
            )}

            {p.tipo === 'ESCALA' && (
              <div className="escala-encuesta">
                {Array.from({ length: 11 }, (_, n) => (
                  <button
                    key={n}
                    type="button"
                    className={valor === n ? 'elegida' : ''}
                    aria-pressed={valor === n}
                    onClick={() => {
                      fijar(n);
                      avanzar(n);
                    }}
                  >
                    {n}
                  </button>
                ))}
              </div>
            )}

            {p.tipo === 'NUMERO' && (
              <input aria-label={p.titulo} type="number" step="any" inputMode="decimal" value={typeof valor === 'number' ? valor : ''} onChange={(ev) => fijar(ev.target.value === '' ? undefined : Number(ev.target.value))} autoFocus />
            )}
            {p.tipo === 'TEXTO' && (
              <input aria-label={p.titulo} maxLength={500} value={typeof valor === 'string' ? valor : ''} onChange={(ev) => fijar(ev.target.value)} autoFocus />
            )}
            {p.tipo === 'TEXTO_LARGO' && (
              <textarea aria-label={p.titulo} rows={4} maxLength={3000} value={typeof valor === 'string' ? valor : ''} onChange={(ev) => fijar(ev.target.value)} autoFocus />
            )}
          </fieldset>
          {aviso && (
            <p className="error" role="alert">
              {aviso}
            </p>
          )}
          <div className="botones-encuesta">
            {atras.length > 0 && (
              <button type="button" className="secundario" onClick={volver}>
                Atrás
              </button>
            )}
            {(p.tipo === 'VARIAS' || p.tipo === 'NUMERO' || p.tipo === 'TEXTO' || p.tipo === 'TEXTO_LARGO' || (!p.obligatoria && valor === undefined)) && (
              <button type="submit" disabled={pendiente}>
                {siguiente(e.preguntas, paso, valor) === -1 && !e.pedirDatos ? (pendiente ? 'Enviando…' : 'Enviar') : valor === undefined && !p.obligatoria ? 'Saltar' : 'Siguiente'}
              </button>
            )}
          </div>
        </form>
      )}

      {paso === DATOS && (
        <form
          className="formulario-publico"
          onSubmit={(ev) => {
            ev.preventDefault();
            mandar(new FormData(ev.currentTarget));
          }}
        >
          <h2>¿A dónde te escribimos?</h2>
          <div className="trampa" aria-hidden="true">
            <label htmlFor={`e-${CAMPO_TRAMPA}`}>No llenar</label>
            <input id={`e-${CAMPO_TRAMPA}`} name={CAMPO_TRAMPA} tabIndex={-1} autoComplete="off" />
          </div>
          <div className="campo">
            <label htmlFor="e-nombres">Nombre *</label>
            <input id="e-nombres" name="nombres" required maxLength={120} autoComplete="given-name" />
          </div>
          <div className="campo">
            <label htmlFor="e-email">Correo</label>
            <input id="e-email" name="email" type="email" maxLength={200} autoComplete="email" />
          </div>
          <div className="campo">
            <label htmlFor="e-telefono">Teléfono</label>
            <input id="e-telefono" name="telefono" type="tel" maxLength={40} autoComplete="tel" />
            <span className="ayuda">Deja al menos el correo o el teléfono.</span>
          </div>
          <div className="botones-encuesta">
            <button type="button" className="secundario" onClick={volver}>
              Atrás
            </button>
            <button type="submit" disabled={pendiente}>
              {pendiente ? 'Enviando…' : 'Enviar'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
