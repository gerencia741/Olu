import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { listarTareas, type VistaTarea } from '@/lib/datos/actividades.ts';
import { mostrarFechaHora, plazo, type Plazo } from '@/nucleo/fechas.ts';
import { marcar } from '../actividades/acciones.ts';

export const dynamic = 'force-dynamic';

const GRUPOS: { clave: Plazo; titulo: string }[] = [
  { clave: 'VENCIDA', titulo: 'Vencidas' },
  { clave: 'HOY', titulo: 'Hoy' },
  { clave: 'PROXIMA', titulo: 'Próximas' },
  { clave: 'SIN_FECHA', titulo: 'Sin fecha' },
];

export default async function PaginaTareas({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  const ctx = await exigirContexto();
  const verEquipo = ctx.rol.alcance !== 'PROPIO';
  const { de: pedido } = await searchParams;
  const de = verEquipo && pedido === 'equipo' ? 'equipo' : 'mias';
  const { pendientes, hechas } = await listarTareas(ctx, de);

  const zona = ctx.empresa.zonaHoraria;
  const ahora = new Date();
  const grupos = GRUPOS.map((g) => ({ ...g, tareas: pendientes.filter((t) => plazo(t.fecha, ahora, zona) === g.clave) })).filter(
    (g) => g.tareas.length > 0,
  );

  return (
    <>
      <h1>Tareas</h1>
      <p className="subtitulo">
        {pendientes.length === 0 ? 'Nada pendiente.' : `${pendientes.length} pendiente${pendientes.length === 1 ? '' : 's'}.`} Se
        crean desde la ficha de un contacto o de una oportunidad.
      </p>

      {verEquipo && (
        <nav className="segmentos">
          <Link href="/tareas" className={de === 'mias' ? 'activo' : undefined}>
            Mías
          </Link>
          <Link href="/tareas?de=equipo" className={de === 'equipo' ? 'activo' : undefined}>
            {ctx.rol.alcance === 'TODO' ? 'De toda la empresa' : 'De mi equipo'}
          </Link>
        </nav>
      )}

      {grupos.map((g) => (
        <section key={g.clave}>
          <h2 className={g.clave === 'VENCIDA' ? 'titulo-vencidas' : undefined}>
            {g.titulo} <span className="cuenta">{g.tareas.length}</span>
          </h2>
          <ListaTareas tareas={g.tareas} zona={zona} verAsignado={de === 'equipo'} />
        </section>
      ))}

      {hechas.length > 0 && (
        <details className="agregar" style={{ marginTop: 28 }}>
          <summary>Hechas en los últimos 7 días ({hechas.length})</summary>
          <ListaTareas tareas={hechas} zona={zona} verAsignado={de === 'equipo'} />
        </details>
      )}
    </>
  );
}

function ListaTareas({ tareas, zona, verAsignado }: { tareas: VistaTarea[]; zona: string; verAsignado: boolean }) {
  return (
    <div className="panel">
      <ul className="lista-tareas">
        {tareas.map((t) => (
          <li key={t.id} className={t.completadaEn ? 'hecha' : undefined}>
            <form action={marcar.bind(null, t.id, !t.completadaEn)}>
              <button
                type="submit"
                className={`casilla ${t.completadaEn ? 'marcada' : ''}`}
                aria-label={t.completadaEn ? `Marcar "${t.titulo}" como pendiente` : `Marcar "${t.titulo}" como hecha`}
              >
                {t.completadaEn ? '✓' : ''}
              </button>
            </form>
            <div className="cuerpo-tarea">
              <strong>{t.titulo}</strong>
              <div className="tenue">
                <Link href={`/contactos/${t.contacto.id}`}>{t.contacto.nombre}</Link>
                {t.oportunidad && (
                  <>
                    {' · '}
                    <Link href={`/oportunidades/${t.oportunidad.id}`}>{t.oportunidad.titulo}</Link>
                  </>
                )}
                {verAsignado && t.asignado && ` · ${t.asignado}`}
              </div>
            </div>
            <div className="vence-tarea tenue">
              {t.completadaEn ? `Hecha ${mostrarFechaHora(t.completadaEn, zona)}` : t.fecha ? mostrarFechaHora(t.fecha, zona) : ''}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
