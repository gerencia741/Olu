import Link from 'next/link';
import type { Filtro, FilaConversacion } from '@/lib/datos/conversaciones.ts';
import { haceCuanto } from '@/nucleo/fechas.ts';
import { IconoCanal } from './IconoCanal.tsx';

const FILTROS: { clave: Filtro; texto: string }[] = [
  { clave: 'abiertas', texto: 'Abiertas' },
  { clave: 'no-leidas', texto: 'No leídas' },
  { clave: 'cerradas', texto: 'Cerradas' },
];

export function Bandeja({
  filas,
  filtro,
  actual,
  zona,
}: {
  filas: FilaConversacion[];
  filtro: Filtro;
  actual?: string;
  zona: string;
}) {
  const ahora = new Date();
  const sufijo = filtro === 'abiertas' ? '' : `?ver=${filtro}`;
  return (
    <aside className="lista-conversaciones">
      <nav className="segmentos">
        {FILTROS.map((f) => (
          <Link
            key={f.clave}
            href={`${actual ? `/conversaciones/${actual}` : '/conversaciones'}${f.clave === 'abiertas' ? '' : `?ver=${f.clave}`}`}
            className={filtro === f.clave ? 'activo' : undefined}
          >
            {f.texto}
          </Link>
        ))}
      </nav>
      {filas.length === 0 ? (
        <p className="vacio">
          {filtro === 'cerradas' ? 'No hay conversaciones cerradas.' : 'No hay conversaciones aquí.'}
        </p>
      ) : (
        <ul>
          {filas.map((f) => (
            <li key={f.id}>
              <Link
                href={`/conversaciones/${f.id}${sufijo}`}
                className={`fila-conversacion${f.id === actual ? ' actual' : ''}${f.noLeida ? ' no-leida' : ''}`}
                aria-current={f.id === actual ? 'page' : undefined}
              >
                <IconoCanal tipo={f.tipo} />
                <span className="cuerpo-fila">
                  <span className="arriba">
                    <strong>{f.contacto}</strong>
                    <time>{haceCuanto(f.ultimoMensajeEn, ahora, zona)}</time>
                  </span>
                  <span className="vista-previa">
                    {f.saliente && (f.porIA ? 'IA: ' : 'Tú: ')}
                    {f.vistaPrevia || 'Sin mensajes'}
                  </span>
                </span>
                {f.noLeida && <span className="punto" aria-label="No leída" />}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
