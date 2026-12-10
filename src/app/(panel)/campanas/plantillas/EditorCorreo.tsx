'use client';
import { useActionState, useMemo, useState, startTransition } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import {
  bloqueNuevo,
  MAXIMO_BLOQUES,
  renderizarHtml,
  TIPOS_BLOQUE,
  type Alineacion,
  type Bloque,
  type Diseno,
  type TipoBloque,
} from '@/correo/diseno.ts';

const EJEMPLO = { nombre: 'Ana', apellidos: 'Pérez', nombre_completo: 'Ana Pérez', responsable: 'Tu equipo' };
const VARIABLES = '{{nombre}}, {{apellidos}}, {{nombre_completo}}, {{empresa}}, {{responsable}}';

type Accion = (p: Estado, d: FormData) => Promise<Estado>;

export function EditorCorreo({
  inicial,
  empresa,
  guardar,
  probar,
}: {
  inicial: { nombre: string; asunto: string; diseno: Diseno };
  empresa: string;
  guardar: Accion;
  probar: Accion;
}) {
  const [nombre, setNombre] = useState(inicial.nombre);
  const [asunto, setAsunto] = useState(inicial.asunto);
  const [d, setD] = useState<Diseno>(inicial.diseno);
  const [nuevo, setNuevo] = useState<TipoBloque>('TEXTO');
  const [ancho, setAncho] = useState<'ESCRITORIO' | 'CELULAR'>('ESCRITORIO');
  const [prueba, enviarPrueba, probando] = useActionState(probar, {});

  const html = useMemo(
    () =>
      renderizarHtml(d, {
        asunto,
        vars: { ...EJEMPLO, empresa },
        pie: { texto: `Recibes este correo porque eres contacto de ${empresa}.`, enlace: { texto: 'No quiero recibir más correos como este', url: '#' } },
      }),
    [d, asunto, empresa],
  );
  const json = JSON.stringify(d);

  const cambiarBloque = (i: number, cambio: Partial<Bloque>) =>
    setD((x) => ({ ...x, bloques: x.bloques.map((b, j) => (j === i ? ({ ...b, ...cambio } as Bloque) : b)) }));
  const mover = (i: number, paso: -1 | 1) =>
    setD((x) => {
      const b = [...x.bloques];
      const j = i + paso;
      if (j < 0 || j >= b.length) return x;
      [b[i], b[j]] = [b[j], b[i]];
      return { ...x, bloques: b };
    });
  const quitar = (i: number) => setD((x) => ({ ...x, bloques: x.bloques.filter((_, j) => j !== i) }));
  const duplicar = (i: number) =>
    setD((x) => (x.bloques.length >= MAXIMO_BLOQUES ? x : { ...x, bloques: [...x.bloques.slice(0, i + 1), { ...x.bloques[i] }, ...x.bloques.slice(i + 1)] }));
  const estilo = (cambio: Partial<Diseno['estilo']>) => setD((x) => ({ ...x, estilo: { ...x.estilo, ...cambio } }));

  return (
    <div className="editor-correo">
      <div className="editor-correo-campos">
        <Formulario accion={guardar} boton="Guardar plantilla">
          <input type="hidden" name="diseno" value={json} />
          <div className="campo">
            <label htmlFor="p-nombre">Nombre de la plantilla</label>
            <input id="p-nombre" name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} required maxLength={120} />
            <small>Solo lo ve tu equipo.</small>
          </div>
          <div className="campo">
            <label htmlFor="p-asunto">Asunto</label>
            <input id="p-asunto" name="asunto" value={asunto} onChange={(e) => setAsunto(e.target.value)} maxLength={200} />
            <small>Se usa si la campaña o la automatización no pone otro.</small>
          </div>

          <fieldset className="lineas">
            <legend>Colores y letra</legend>
            <div className="colores-correo">
              <Color etiqueta="Fondo" valor={d.estilo.fondo} cambiar={(v) => estilo({ fondo: v })} />
              <Color etiqueta="Hoja" valor={d.estilo.hoja} cambiar={(v) => estilo({ hoja: v })} />
              <Color etiqueta="Botones y enlaces" valor={d.estilo.principal} cambiar={(v) => estilo({ principal: v })} />
              <Color etiqueta="Texto" valor={d.estilo.texto} cambiar={(v) => estilo({ texto: v })} />
              <label className="campo">
                <span>Letra</span>
                <select value={d.estilo.fuente} onChange={(e) => estilo({ fuente: e.target.value as 'SANS' | 'SERIF' })}>
                  <option value="SANS">Sin remates (Arial)</option>
                  <option value="SERIF">Con remates (Georgia)</option>
                </select>
              </label>
            </div>
          </fieldset>

          <ol className="bloques-correo">
            {d.bloques.map((b, i) => (
              <li key={i} className={`bloque-correo ${b.tipo}`}>
                <header>
                  <strong>{TIPOS_BLOQUE[b.tipo]}</strong>
                  <span className="acciones-paso">
                    <button type="button" className="enlace" onClick={() => mover(i, -1)} disabled={i === 0} aria-label={`Subir bloque ${i + 1}`}>
                      ↑
                    </button>
                    <button type="button" className="enlace" onClick={() => mover(i, 1)} disabled={i === d.bloques.length - 1} aria-label={`Bajar bloque ${i + 1}`}>
                      ↓
                    </button>
                    <button type="button" className="enlace" onClick={() => duplicar(i)} aria-label={`Duplicar bloque ${i + 1}`}>
                      Duplicar
                    </button>
                    <button type="button" className="enlace" onClick={() => quitar(i)} aria-label={`Quitar bloque ${i + 1}`}>
                      Quitar
                    </button>
                  </span>
                </header>
                <CamposBloque b={b} cambiar={(c) => cambiarBloque(i, c)} n={i + 1} />
              </li>
            ))}
          </ol>
          <div className="agregar-paso">
            <select value={nuevo} onChange={(e) => setNuevo(e.target.value as TipoBloque)} aria-label="Tipo de bloque">
              {(Object.keys(TIPOS_BLOQUE) as TipoBloque[]).map((t) => (
                <option key={t} value={t}>
                  {TIPOS_BLOQUE[t]}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="secundario"
              disabled={d.bloques.length >= MAXIMO_BLOQUES}
              onClick={() => setD((x) => ({ ...x, bloques: [...x.bloques, bloqueNuevo(nuevo)] }))}
            >
              Agregar bloque
            </button>
          </div>
          <p className="nota">
            En títulos, textos y asunto puedes usar {VARIABLES}. En el texto: **negrita**, *cursiva* y [texto del enlace](https://…).
          </p>
        </Formulario>
      </div>

      <aside className="editor-correo-vista">
        <div className="vista-barra">
          <span>Vista previa{asunto ? <>: <strong>{asunto.replace(/\{\{\s*nombre\s*\}\}/gi, EJEMPLO.nombre)}</strong></> : null}</span>
          <span className="segmentado">
            <button type="button" className={ancho === 'ESCRITORIO' ? 'activo' : ''} onClick={() => setAncho('ESCRITORIO')}>
              Computadora
            </button>
            <button type="button" className={ancho === 'CELULAR' ? 'activo' : ''} onClick={() => setAncho('CELULAR')}>
              Celular
            </button>
          </span>
        </div>
        <iframe
          title="Vista previa del correo"
          srcDoc={html}
          sandbox=""
          className={`vista-correo ${ancho === 'CELULAR' ? 'celular' : ''}`}
        />
        <form
          className="probar-correo"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData();
            f.set('nombre', nombre);
            f.set('asunto', asunto);
            f.set('diseno', json);
            startTransition(() => enviarPrueba(f));
          }}
        >
          <button type="submit" className="secundario" disabled={probando}>
            {probando ? 'Enviando…' : 'Enviarme una prueba'}
          </button>
          <small>Llega a tu correo con tus datos en las variables.</small>
          {prueba.error && <p className="error">{prueba.error}</p>}
          {prueba.ok && <p className="aviso">{prueba.ok}</p>}
        </form>
      </aside>
    </div>
  );
}

function Color({ etiqueta, valor, cambiar }: { etiqueta: string; valor: string; cambiar: (v: string) => void }) {
  return (
    <label className="campo color-correo">
      <span>{etiqueta}</span>
      <input type="color" value={valor} onChange={(e) => cambiar(e.target.value)} />
    </label>
  );
}

function SelectorAlineacion({ valor, cambiar, n }: { valor: Alineacion; cambiar: (a: Alineacion) => void; n: number }) {
  return (
    <label className="campo">
      <span>Alineación</span>
      <select value={valor} onChange={(e) => cambiar(e.target.value as Alineacion)} aria-label={`Alineación del bloque ${n}`}>
        <option value="IZQUIERDA">Izquierda</option>
        <option value="CENTRO">Centro</option>
        <option value="DERECHA">Derecha</option>
      </select>
    </label>
  );
}

function CamposBloque({ b, cambiar, n }: { b: Bloque; cambiar: (c: Partial<Bloque>) => void; n: number }) {
  switch (b.tipo) {
    case 'TITULO':
      return (
        <div className="fila-campos">
          <label className="campo ancho">
            <span>Título</span>
            <input value={b.texto} maxLength={300} onChange={(e) => cambiar({ texto: e.target.value })} />
          </label>
          <label className="campo">
            <span>Tamaño</span>
            <select value={b.tamano} onChange={(e) => cambiar({ tamano: e.target.value as 'GRANDE' | 'MEDIANO' })}>
              <option value="GRANDE">Grande</option>
              <option value="MEDIANO">Mediano</option>
            </select>
          </label>
          <SelectorAlineacion valor={b.alineacion} cambiar={(a) => cambiar({ alineacion: a })} n={n} />
        </div>
      );
    case 'TEXTO':
      return (
        <>
          <label className="campo">
            <span>Texto</span>
            <textarea rows={5} value={b.texto} maxLength={5000} onChange={(e) => cambiar({ texto: e.target.value })} />
            <small>Una línea en blanco separa párrafos.</small>
          </label>
          <SelectorAlineacion valor={b.alineacion} cambiar={(a) => cambiar({ alineacion: a })} n={n} />
        </>
      );
    case 'BOTON':
      return (
        <div className="fila-campos">
          <label className="campo">
            <span>Qué dice</span>
            <input value={b.texto} maxLength={80} onChange={(e) => cambiar({ texto: e.target.value })} />
          </label>
          <label className="campo ancho">
            <span>A dónde lleva</span>
            <input value={b.url} maxLength={1000} placeholder="https://" onChange={(e) => cambiar({ url: e.target.value.trim() })} />
          </label>
          <SelectorAlineacion valor={b.alineacion} cambiar={(a) => cambiar({ alineacion: a })} n={n} />
        </div>
      );
    case 'IMAGEN':
      return (
        <>
          <label className="campo">
            <span>Dirección de la imagen</span>
            <input value={b.url} maxLength={1000} placeholder="https://…/foto.jpg" onChange={(e) => cambiar({ url: e.target.value.trim() })} />
            <small>Una imagen ya publicada en internet (https). JPG, PNG o GIF.</small>
          </label>
          <div className="fila-campos">
            <label className="campo ancho">
              <span>Descripción (si no se carga)</span>
              <input value={b.alt} maxLength={200} onChange={(e) => cambiar({ alt: e.target.value })} />
            </label>
            <label className="campo">
              <span>Ancho</span>
              <select value={b.ancho} onChange={(e) => cambiar({ ancho: Number(e.target.value) })}>
                {[100, 75, 50, 33].map((a) => (
                  <option key={a} value={a}>
                    {a} %
                  </option>
                ))}
              </select>
            </label>
            <SelectorAlineacion valor={b.alineacion} cambiar={(a) => cambiar({ alineacion: a })} n={n} />
          </div>
          <label className="campo">
            <span>Enlace al tocarla (opcional)</span>
            <input value={b.enlace} maxLength={1000} placeholder="https://" onChange={(e) => cambiar({ enlace: e.target.value.trim() })} />
          </label>
        </>
      );
    case 'SEPARADOR':
      return <p className="nota">Una línea fina para separar secciones.</p>;
    case 'ESPACIO':
      return (
        <label className="campo">
          <span>Alto</span>
          <select value={b.alto} onChange={(e) => cambiar({ alto: Number(e.target.value) })}>
            {[8, 16, 24, 40, 64].map((a) => (
              <option key={a} value={a}>
                {a} px
              </option>
            ))}
          </select>
        </label>
      );
  }
}
