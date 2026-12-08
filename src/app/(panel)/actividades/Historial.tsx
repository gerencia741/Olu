import Link from 'next/link';
import type { VistaActividad } from '@/lib/datos/actividades.ts';
import { haceCuanto, mostrarFechaHora, plazo } from '@/nucleo/fechas.ts';
import { eliminar, marcar } from './acciones.ts';

const ETIQUETA: Record<VistaActividad['tipo'], string> = {
  NOTA: 'Nota',
  TAREA: 'Tarea',
  LLAMADA: 'Llamada',
  REUNION: 'Reunión',
  SISTEMA: 'Registro',
};

/** Línea de tiempo: tareas pendientes primero, después lo más reciente. */
export function Historial({
  actividades,
  zona,
  mostrarOportunidad = true,
}: {
  actividades: VistaActividad[];
  zona: string;
  mostrarOportunidad?: boolean;
}) {
  if (actividades.length === 0) return <p className="vacio">Sin actividad todavía.</p>;
  const ahora = new Date();

  return (
    <ol className="historial">
      {actividades.map((a) => {
        const pendiente = a.tipo === 'TAREA' && !a.completadaEn;
        const estado = pendiente ? plazo(a.fecha, ahora, zona) : null;
        return (
          <li key={a.id} className={`item-historial ${a.tipo} ${a.completadaEn ? 'hecha' : ''} ${estado ?? ''}`}>
            <div className="marca-tipo" aria-hidden />
            <div className="cuerpo-historial">
              <div className="cabeza-historial">
                {a.puedeCompletar && (
                  <form action={marcar.bind(null, a.id, !a.completadaEn)}>
                    <button
                      type="submit"
                      className={`casilla ${a.completadaEn ? 'marcada' : ''}`}
                      aria-label={a.completadaEn ? `Marcar "${a.titulo}" como pendiente` : `Marcar "${a.titulo}" como hecha`}
                    >
                      {a.completadaEn ? '✓' : ''}
                    </button>
                  </form>
                )}
                <span className="tipo-historial">{ETIQUETA[a.tipo]}</span>
                <strong className="titulo-historial">{a.titulo}</strong>
              </div>

              {a.detalle && a.detalle !== a.titulo && <p className="detalle-historial">{a.detalle}</p>}

              <div className="meta-historial">
                {a.fecha && (
                  <span className={estado === 'VENCIDA' ? 'vencida' : undefined}>
                    {a.tipo === 'TAREA' ? (estado === 'VENCIDA' ? 'Venció ' : 'Vence ') : ''}
                    {mostrarFechaHora(a.fecha, zona)}
                  </span>
                )}
                {a.asignado && <span>Para {a.asignado}</span>}
                {mostrarOportunidad && a.oportunidad && (
                  <Link href={`/oportunidades/${a.oportunidad.id}`}>{a.oportunidad.titulo}</Link>
                )}
                <span>
                  {a.autor ?? 'Sistema'} · {haceCuanto(a.creadoEn, ahora, zona)}
                </span>
                {a.puedeBorrar && (
                  <form action={eliminar.bind(null, a.id)} className="borrar-historial">
                    <button type="submit" className="enlace">Borrar</button>
                  </form>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
