'use client';
import { useEffect, useState } from 'react';

/** Dirección pública con botón para copiarla (y, si se pide, el código para incrustar). */
export function EnlacePublico({ ruta, incrustar = false, activo = true }: { ruta: string; incrustar?: boolean; activo?: boolean }) {
  const [origen, setOrigen] = useState('');
  const [copiado, setCopiado] = useState('');
  useEffect(() => setOrigen(window.location.origin), []);
  const url = `${origen}${ruta}`;
  const codigo = `<iframe src="${url}?incrustado=1" style="width:100%;min-height:560px;border:0" title="Formulario"></iframe>`;
  const copiar = (texto: string, que: string) =>
    navigator.clipboard.writeText(texto).then(
      () => setCopiado(que),
      () => setCopiado(''),
    );

  return (
    <div className="enlace-publico">
      <div className="fila-enlace">
        <code>{url || ruta}</code>
        <button type="button" className="secundario" onClick={() => copiar(url, 'enlace')}>
          {copiado === 'enlace' ? 'Copiado' : 'Copiar'}
        </button>
        {activo && (
          <a href={ruta} target="_blank" rel="noreferrer" className="boton secundario">
            Abrir
          </a>
        )}
      </div>
      {!activo && <p className="ayuda">Está desactivado: el enlace no muestra nada hasta que lo actives.</p>}
      {incrustar && (
        <details>
          <summary>Código para ponerlo en tu sitio web</summary>
          <div className="fila-enlace">
            <code className="codigo">{codigo}</code>
            <button type="button" className="secundario" onClick={() => copiar(codigo, 'codigo')}>
              {copiado === 'codigo' ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        </details>
      )}
    </div>
  );
}
