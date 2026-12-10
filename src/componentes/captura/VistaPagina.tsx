import Link from 'next/link';
import type { PaginaLista } from '@/lib/datos/captura.ts';
import { textoSobre } from '@/captura/reglas.ts';
import { FormularioPublico } from './FormularioPublico.tsx';

/** Pinta una página de captura. Todo el texto va como texto: nada se interpreta como HTML. */
export function VistaPagina({ p, ficha, paginaId }: { p: PaginaLista; ficha: string; paginaId: string | null }) {
  const estilo = { '--color-pagina': p.color, '--texto-sobre-color': textoSobre(p.color) } as React.CSSProperties;
  return (
    <div className="pagina-captura" style={estilo}>
      {p.bloques.map((b, i) => {
        switch (b.tipo) {
          case 'ENCABEZADO':
            return (
              <header key={i} className="bloque-encabezado">
                <div>
                  <p className="empresa-publica">{p.empresa}</p>
                  <h1>{b.titulo}</h1>
                  {b.subtitulo && <p>{b.subtitulo}</p>}
                </div>
                {b.imagen && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={b.imagen} alt="" referrerPolicy="no-referrer" />
                )}
              </header>
            );
          case 'TEXTO':
            return (
              <section key={i} className="bloque-texto">
                {b.titulo && <h2>{b.titulo}</h2>}
                {b.texto.split(/\n{2,}/).map((parrafo, j) => (
                  <p key={j}>{parrafo}</p>
                ))}
              </section>
            );
          case 'LISTA':
            return (
              <section key={i} className="bloque-lista">
                {b.titulo && <h2>{b.titulo}</h2>}
                <ul>
                  {b.items.map((x, j) => (
                    <li key={j}>{x}</li>
                  ))}
                </ul>
              </section>
            );
          case 'IMAGEN':
            return (
              <figure key={i} className="bloque-imagen">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={b.url} alt={b.alt} referrerPolicy="no-referrer" loading="lazy" />
              </figure>
            );
          case 'BOTON':
            return (
              <div key={i} className="bloque-boton">
                <a href={b.url} className="boton-pagina" rel="noopener noreferrer">
                  {b.texto}
                </a>
              </div>
            );
          case 'FORMULARIO':
            return b.formulario ? (
              <section key={i} className="bloque-formulario">
                <FormularioPublico f={b.formulario} ficha={ficha} paginaId={paginaId} />
              </section>
            ) : null;
          case 'RESERVA':
            return b.ruta ? (
              <div key={i} className="bloque-boton">
                <Link href={b.ruta} className="boton-pagina">
                  {b.texto || `Reservar: ${b.nombre}`}
                </Link>
              </div>
            ) : null;
        }
      })}
      <footer className="pie-pagina-captura">{p.empresa}</footer>
    </div>
  );
}
