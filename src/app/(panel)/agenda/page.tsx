import Link from 'next/link';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { listarCitas } from '@/lib/datos/agenda.ts';
import { DIAS_SEMANA, diaSemana, sumarDias } from '@/nucleo/agenda.ts';
import { diaLocal, localAUtc } from '@/nucleo/fechas.ts';
import { ListaCitas } from './ListaCitas.tsx';

export const dynamic = 'force-dynamic';

function lunesDe(dia: string): string {
  return sumarDias(dia, -((diaSemana(dia) + 6) % 7));
}

export default async function PaginaAgenda({ searchParams }: { searchParams: Promise<{ semana?: string; de?: string }> }) {
  const ctx = await exigirContexto();
  const zona = ctx.empresa.zonaHoraria;
  const { semana, de: pedido } = await searchParams;
  const verEquipo = ctx.rol.alcance !== 'PROPIO';
  const de = verEquipo && pedido === 'equipo' ? 'equipo' : 'mias';
  const hoy = diaLocal(new Date(), zona);
  const lunes = lunesDe(semana && /^\d{4}-\d{2}-\d{2}$/.test(semana) ? semana : hoy);
  const desde = localAUtc(`${lunes}T00:00`, zona)!;
  const hasta = localAUtc(`${sumarDias(lunes, 7)}T00:00`, zona)!;
  const citas = await listarCitas(ctx, desde, hasta, de);

  const dias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, i));
  const enlace = (s: string) => `/agenda?semana=${s}${de === 'equipo' ? '&de=equipo' : ''}`;
  const rango = new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const programadas = citas.filter((c) => c.estado === 'PROGRAMADA').length;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Agenda</h1>
          <p className="subtitulo">
            {programadas === 0 ? 'Sin citas programadas esta semana.' : `${programadas} cita${programadas === 1 ? '' : 's'} programada${programadas === 1 ? '' : 's'} esta semana.`}{' '}
            Se agendan desde la ficha de un contacto
            {puede(ctx, 'CONFIGURAR') ? (
              <>
                {' '}o las reservan los clientes en tus <Link href="/captura/calendarios">calendarios de reserva</Link>.
              </>
            ) : (
              '.'
            )}
          </p>
        </div>
        <div className="fila-acciones">
          <Link className="boton secundario" href="/agenda/calendario">
            Mi calendario (Google / Outlook)
          </Link>
        </div>
      </div>

      <div className="barra-agenda">
        {verEquipo && (
          <nav className="segmentos">
            <Link href={`/agenda?semana=${lunes}`} className={de === 'mias' ? 'activo' : undefined}>
              Mías
            </Link>
            <Link href={`/agenda?semana=${lunes}&de=equipo`} className={de === 'equipo' ? 'activo' : undefined}>
              {ctx.rol.alcance === 'TODO' ? 'De toda la empresa' : 'De mi equipo'}
            </Link>
          </nav>
        )}
        <nav className="semana" aria-label="Semana">
          <Link href={enlace(sumarDias(lunes, -7))} aria-label="Semana anterior">←</Link>
          <span>
            {rango.format(new Date(`${lunes}T12:00:00Z`))} – {rango.format(new Date(`${sumarDias(lunes, 6)}T12:00:00Z`))}
          </span>
          <Link href={enlace(sumarDias(lunes, 7))} aria-label="Semana siguiente">→</Link>
          {lunes !== lunesDe(hoy) && <Link href={enlace(hoy)}>Hoy</Link>}
        </nav>
      </div>

      <div className="semana-agenda">
        {dias.map((d) => {
          const delDia = citas.filter((c) => diaLocal(c.inicio, zona) === d);
          return (
            <section key={d} className={`dia-agenda ${d === hoy ? 'hoy' : ''}`} aria-label={`${DIAS_SEMANA[diaSemana(d)]} ${d}`}>
              <h2>
                {DIAS_SEMANA[diaSemana(d)]} <span>{+d.slice(8)}</span>
              </h2>
              {delDia.length ? (
                <ListaCitas citas={delDia} zona={zona} verResponsable={de === 'equipo'} />
              ) : (
                <p className="vacio">—</p>
              )}
            </section>
          );
        })}
      </div>
    </>
  );
}
