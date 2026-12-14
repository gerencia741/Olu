import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarEncuesta, resultadosEncuesta } from '@/lib/datos/encuestas.ts';
import { haceCuanto } from '@/nucleo/fechas.ts';

export const dynamic = 'force-dynamic';

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

export default async function ResultadosEncuesta({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirPermiso('CONFIGURAR');
  const [e, r] = await Promise.all([cargarEncuesta(ctx, id), resultadosEncuesta(ctx, id)]);
  if (!e || !r) notFound();
  const ahora = new Date();
  return (
    <>
      <p className="miga">
        <Link href={`/captura/encuestas/${e.id}`}>← {e.nombre}</Link>
      </p>
      <h2>Resultados</h2>
      <div className="tarjetas">
        <div className="tarjeta destacada">
          <div className="rotulo">Respuestas</div>
          <div className="valor">{r.total}</div>
          <div className="nota">{r.total > 500 ? 'el resumen usa las últimas 500' : e.pedirDatos ? 'cada una crea o completa un contacto' : 'anónimas'}</div>
        </div>
        {r.hayPuntaje && (
          <div className="tarjeta">
            <div className="rotulo">Puntaje promedio</div>
            <div className="valor">{r.promedioPuntaje === null ? '—' : r.promedioPuntaje.toLocaleString('es-EC')}</div>
          </div>
        )}
        {r.porResultado.map((x) => (
          <div key={x.titulo} className="tarjeta">
            <div className="rotulo">{x.titulo}</div>
            <div className="valor">{x.veces}</div>
            <div className="nota">{pct(x.veces, Math.min(r.total, 500))} % de las respuestas</div>
          </div>
        ))}
      </div>

      {r.total === 0 ? (
        <p className="vacio panel">Todavía nadie respondió.</p>
      ) : (
        <div className="dos-columnas">
          <section>
            <h3 style={{ marginTop: 0 }}>Por pregunta</h3>
            {r.resumen.map((p, i) => (
              <div key={p.id} className="panel relleno resumen-pregunta">
                <h4>
                  {i + 1}. {p.titulo}
                </h4>
                <p className="tenue">{p.respondieron === 1 ? "1 respondió" : `${p.respondieron} respondieron`}</p>
                {p.conteo.length > 0 && (
                  <div className="barras-estrellas">
                    {p.conteo.map((c) => (
                      <div key={c.texto} className="fila-opcion">
                        <span>{c.texto}</span>
                        <span className="barra-estrella">
                          <span style={{ width: `${pct(c.veces, p.respondieron)}%` }} />
                        </span>
                        <span className="tenue">
                          {c.veces} ({pct(c.veces, p.respondieron)} %)
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {p.promedio !== null && <p>Promedio: {p.promedio.toLocaleString('es-EC')}</p>}
                {p.nps !== null && (
                  <p>
                    NPS: <strong>{p.nps}</strong> <span className="tenue">(los que ponen 9 o 10 menos los que ponen de 0 a 6)</span>
                  </p>
                )}
                {p.textos.length > 0 && (
                  <ul className="lista-simple">
                    {p.textos.map((t, k) => (
                      <li key={k}>«{t}»</li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
          <section>
            <h3 style={{ marginTop: 0 }}>Últimas respuestas</h3>
            <ul className="envios">
              {r.ultimas.map((x) => (
                <li key={x.id} className="panel">
                  <header>
                    {x.contacto ? <Link href={`/contactos/${x.contacto.id}`}>{x.contacto.nombre}</Link> : <span className="tenue">Anónima</span>}
                    <span className="tenue">
                      {r.hayPuntaje && `${x.puntaje} pts${x.resultado ? ` · ${x.resultado}` : ''} · `}
                      {haceCuanto(x.creadoEn, ahora, ctx.empresa.zonaHoraria)}
                    </span>
                  </header>
                  <dl>
                    {x.respuestas.map((a, k) => (
                      <div key={k}>
                        <dt>{a.titulo}</dt>
                        <dd>{a.valor}</dd>
                      </div>
                    ))}
                  </dl>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
