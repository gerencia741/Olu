'use client';
import Link from 'next/link';
import { useOptimistic, useState, startTransition } from 'react';
import type { Columna } from '@/lib/datos/oportunidades.ts';
import { dinero } from '@/lib/formato.ts';
import { mover } from './acciones.ts';

/** Tablero kanban: se arrastra una tarjeta a otra etapa y se guarda al soltar. */
export function Tablero({ columnas, moneda }: { columnas: Columna[]; moneda: string }) {
  const [vista, moverLocal] = useOptimistic(columnas, (actual, p: { id: string; destino: string }) => {
    const tarjeta = actual.flatMap((c) => c.tarjetas).find((t) => t.id === p.id);
    if (!tarjeta) return actual;
    return actual.map((c) => {
      const sin = c.tarjetas.filter((t) => t.id !== p.id);
      const tarjetas = c.id === p.destino ? [tarjeta, ...sin] : sin;
      return { ...c, tarjetas, total: tarjetas.reduce((s, t) => s + t.valor, 0) };
    });
  });
  const [sobre, setSobre] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  function soltar(destino: string, id: string) {
    setSobre(null);
    const origen = vista.find((c) => c.tarjetas.some((t) => t.id === id));
    if (!origen || origen.id === destino) return;
    startTransition(async () => {
      moverLocal({ id, destino });
      const ok = await mover(id, destino).catch(() => false);
      setError(ok ? null : 'No se pudo mover la oportunidad.');
    });
  }

  return (
    <>
      {error && <p className="error">{error}</p>}
      <div className="tablero">
        {vista.map((col) => (
          <section
            key={col.id}
            className={`columna ${col.tipo} ${sobre === col.id ? 'sobre' : ''}`}
            onDragOver={(e) => {
              e.preventDefault();
              setSobre(col.id);
            }}
            onDragLeave={() => setSobre((s) => (s === col.id ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              soltar(col.id, e.dataTransfer.getData('text/plain'));
            }}
          >
            <header>
              <div className="nombre-columna">
                {col.nombre} <span className="cuenta">{col.tarjetas.length}</span>
              </div>
              <div className="tenue">
                {dinero(col.total, moneda)} · {col.probabilidad}%
              </div>
            </header>
            {col.tarjetas.map((t) => (
              <article
                key={t.id}
                className="tarjeta-op"
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData('text/plain', t.id);
                  e.dataTransfer.effectAllowed = 'move';
                }}
              >
                <Link href={`/oportunidades/${t.id}`} draggable={false}>
                  {t.titulo}
                </Link>
                <div className="tenue">{t.contacto}</div>
                <div className="pie-op">
                  <strong>{dinero(t.valor, moneda)}</strong>
                  {t.responsable && <span className="tenue">{t.responsable}</span>}
                </div>
                {/* Alternativa al arrastre: en celulares el drag and drop no existe. */}
                <select
                  className="mover-a"
                  aria-label={`Mover "${t.titulo}" a otra etapa`}
                  value={col.id}
                  onChange={(e) => soltar(e.target.value, t.id)}
                >
                  {vista.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id === col.id ? `En: ${c.nombre}` : `Mover a: ${c.nombre}`}
                    </option>
                  ))}
                </select>
              </article>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
