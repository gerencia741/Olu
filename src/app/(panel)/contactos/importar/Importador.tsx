'use client';
import { useState, useTransition } from 'react';
import Link from 'next/link';
import { decodificar, detectarSeparador, leerCsv } from '@/nucleo/csv.ts';
import { adivinarDestinos, DESTINOS_BASE, MAX_FILAS, type Destino, type OpcionesImportacion } from '@/contactos/importar.ts';
import type { PedidoImportacion, Resumen } from '@/lib/datos/importar.ts';

interface Props {
  defs: { clave: string; etiqueta: string }[];
  responsables: { id: string; nombre: string }[];
  miId: string;
  revisar: (p: PedidoImportacion) => Promise<Resumen>;
  importar: (p: PedidoImportacion) => Promise<Resumen>;
}

const TAMANO_MAXIMO = 8 * 1024 * 1024;

export function Importador({ defs, responsables, miId, revisar, importar }: Props) {
  const [archivo, setArchivo] = useState('');
  const [texto, setTexto] = useState('');
  const [separador, setSeparador] = useState<string>(',');
  const [filas, setFilas] = useState<string[][]>([]);
  const [destinos, setDestinos] = useState<Destino[]>([]);
  const [opciones, setOpciones] = useState<OpcionesImportacion>({
    etiqueta: '',
    origen: 'Importación',
    responsableId: miId,
    duplicados: 'ACTUALIZAR',
    automatizaciones: false,
  });
  const [resumen, setResumen] = useState<Resumen | null>(null);
  const [hecho, setHecho] = useState<Resumen | null>(null);
  const [error, setError] = useState('');
  const [pendiente, empezar] = useTransition();

  const pedido = (): PedidoImportacion => ({ archivo, texto, separador, destinos, opciones });

  async function leer(f: File | undefined) {
    setError('');
    setResumen(null);
    setHecho(null);
    if (!f) return;
    if (f.size > TAMANO_MAXIMO) return setError('El archivo pasa de 8 MB. Divídelo en partes.');
    if (/\.xlsx?$/i.test(f.name)) {
      return setError('Ese es un archivo de Excel. En Excel: Archivo → Guardar como → "CSV UTF-8 (delimitado por comas)", y sube ese.');
    }
    const t = decodificar(new Uint8Array(await f.arrayBuffer()));
    const sep = detectarSeparador(t);
    const todas = leerCsv(t, sep);
    if (todas.length < 2) return setError('No encontramos filas en el archivo. ¿Tiene encabezados en la primera fila?');
    if (todas.length - 1 > MAX_FILAS) return setError(`Tiene ${todas.length - 1} filas: el máximo es ${MAX_FILAS}. Divídelo en partes.`);
    setArchivo(f.name);
    setTexto(t);
    setSeparador(sep);
    setFilas(todas);
    setDestinos(adivinarDestinos(todas[0], defs));
  }

  const cambiarDestino = (i: number, d: Destino) => {
    setResumen(null);
    // Un destino solo puede venir de una columna.
    setDestinos((ant) => ant.map((x, k) => (k === i ? d : d && x === d ? '' : x)));
  };
  const cambiarOpcion = <K extends keyof OpcionesImportacion>(k: K, v: OpcionesImportacion[K]) => {
    setResumen(null);
    setOpciones((o) => ({ ...o, [k]: v }));
  };

  if (hecho) {
    return (
      <div className="panel relleno">
        <h2>Listo</h2>
        <p className="aviso">
          {hecho.nuevos} contacto{hecho.nuevos === 1 ? '' : 's'} nuevo{hecho.nuevos === 1 ? '' : 's'}
          {hecho.actualizar > 0 && `, ${hecho.actualizar} actualizado${hecho.actualizar === 1 ? '' : 's'}`}
          {hecho.omitidos > 0 && `, ${hecho.omitidos} ya existían y se saltaron`}
          {hecho.errores.length > 0 && `, ${hecho.errores.length} fila${hecho.errores.length === 1 ? '' : 's'} con problemas`}.
        </p>
        <Errores errores={hecho.errores} />
        <div className="fila-acciones">
          <Link href={opciones.etiqueta ? `/contactos?etiquetas=${encodeURIComponent(opciones.etiqueta)}` : '/contactos'} className="boton">
            Ver los contactos
          </Link>
          <button type="button" className="secundario" onClick={() => location.reload()}>
            Importar otro archivo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="pasos-importar">
      <div className="panel relleno">
        <h2>1. Elige el archivo</h2>
        <p className="nota">
          Un CSV con los encabezados en la primera fila (nombre, correo, teléfono…). Desde Excel: Archivo → Guardar como → «CSV UTF-8».
          Hasta {MAX_FILAS.toLocaleString('es')} filas.
        </p>
        <input type="file" accept=".csv,text/csv,.txt" onChange={(e) => leer(e.target.files?.[0])} aria-label="Archivo CSV" />
        {error && <p className="error">{error}</p>}
      </div>

      {filas.length > 0 && (
        <>
          <div className="panel relleno">
            <h2>2. ¿Qué es cada columna?</h2>
            <p className="nota">
              {archivo}: {filas.length - 1} fila{filas.length === 2 ? '' : 's'}. Lo que dejes en «No importar» se ignora.
            </p>
            <div className="mapeo">
              <strong>Columna del archivo</strong>
              <strong>Va a</strong>
              <strong>Ejemplo</strong>
              {filas[0].map((enc, i) => (
                <Fila key={i} i={i} enc={enc} destino={destinos[i] ?? ''} ejemplo={filas.slice(1, 4).map((f) => f[i]).filter(Boolean).join(' · ')} defs={defs} cambiar={cambiarDestino} />
              ))}
            </div>
          </div>

          <div className="panel relleno">
            <h2>3. Opciones</h2>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="i-etiqueta">Etiqueta para todos</label>
                <input id="i-etiqueta" value={opciones.etiqueta} onChange={(e) => cambiarOpcion('etiqueta', e.target.value)} placeholder="feria-quito-2026" />
                <small>Sirve para encontrarlos después o mandarles una campaña.</small>
              </div>
              <div className="campo">
                <label htmlFor="i-origen">Origen (si la fila no trae)</label>
                <input id="i-origen" value={opciones.origen} onChange={(e) => cambiarOpcion('origen', e.target.value)} />
              </div>
            </div>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="i-resp">Responsable (si la fila no trae)</label>
                <select id="i-resp" value={opciones.responsableId} onChange={(e) => cambiarOpcion('responsableId', e.target.value)}>
                  {responsables.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label htmlFor="i-dup">Si el contacto ya existe (mismo correo o teléfono)</label>
                <select id="i-dup" value={opciones.duplicados} onChange={(e) => cambiarOpcion('duplicados', e.target.value as OpcionesImportacion['duplicados'])}>
                  <option value="ACTUALIZAR">Completar lo que le falte (no se borra nada)</option>
                  <option value="SALTAR">Dejarlo como está</option>
                </select>
              </div>
            </div>
            <label className="casilla-texto">
              <input type="checkbox" checked={opciones.automatizaciones} onChange={(e) => cambiarOpcion('automatizaciones', e.target.checked)} />
              Correr las automatizaciones de «Se crea un contacto» con los nuevos (por ejemplo, un mensaje de bienvenida)
            </label>
          </div>

          <div className="panel relleno">
            <h2>4. Revisar e importar</h2>
            {resumen?.error && <p className="error">{resumen.error}</p>}
            {resumen && !resumen.error && (
              <>
                <p className="audiencia">
                  <span>
                    <strong>{resumen.nuevos}</strong> nuevo{resumen.nuevos === 1 ? '' : 's'}
                  </span>
                  <span>
                    <strong>{resumen.actualizar}</strong> se completan
                  </span>
                  {resumen.omitidos > 0 && <span className="tenue">{resumen.omitidos} ya existen y se saltan</span>}
                  {resumen.errores.length > 0 && <span className="texto-alerta">{resumen.errores.length} con problemas (no entran)</span>}
                </p>
                <Errores errores={resumen.errores} />
              </>
            )}
            <div className="fila-acciones">
              <button
                type="button"
                className={resumen && !resumen.error ? 'secundario' : undefined}
                disabled={pendiente}
                onClick={() => empezar(async () => setResumen(await revisar(pedido())))}
              >
                {pendiente && !resumen ? 'Revisando…' : 'Revisar'}
              </button>
              {resumen && !resumen.error && resumen.nuevos + resumen.actualizar > 0 && (
                <button
                  type="button"
                  disabled={pendiente}
                  onClick={() =>
                    empezar(async () => {
                      const r = await importar(pedido());
                      if (r.error) setResumen(r);
                      else setHecho(r);
                    })
                  }
                >
                  {pendiente ? 'Importando…' : `Importar ${resumen.nuevos + resumen.actualizar} contactos`}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Fila({
  i,
  enc,
  destino,
  ejemplo,
  defs,
  cambiar,
}: {
  i: number;
  enc: string;
  destino: Destino;
  ejemplo: string;
  defs: { clave: string; etiqueta: string }[];
  cambiar: (i: number, d: Destino) => void;
}) {
  return (
    <>
      <label htmlFor={`col-${i}`}>{enc || `Columna ${i + 1}`}</label>
      <select id={`col-${i}`} value={destino} onChange={(e) => cambiar(i, e.target.value as Destino)}>
        <option value="">No importar</option>
        <optgroup label="Datos del contacto">
          {Object.entries(DESTINOS_BASE).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </optgroup>
        {defs.length > 0 && (
          <optgroup label="Campos personalizados">
            {defs.map((d) => (
              <option key={d.clave} value={`campo:${d.clave}`}>
                {d.etiqueta}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <span className="ejemplo" title={ejemplo}>
        {ejemplo || '—'}
      </span>
    </>
  );
}

function Errores({ errores }: { errores: { fila: number; motivo: string }[] }) {
  if (!errores.length) return null;
  return (
    <details>
      <summary>Ver las filas con problemas</summary>
      <table className="vista-csv">
        <thead>
          <tr>
            <th className="num">Fila</th>
            <th>Motivo</th>
          </tr>
        </thead>
        <tbody>
          {errores.map((e) => (
            <tr key={e.fila}>
              <td className="num">{e.fila}</td>
              <td>{e.motivo}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
