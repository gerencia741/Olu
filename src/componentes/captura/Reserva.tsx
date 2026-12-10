'use client';
import { useActionState, useState, startTransition } from 'react';
import Link from 'next/link';
import { CAMPO_TRAMPA } from '@/captura/reglas.ts';
import { reservarPublico } from '@/app/r/acciones.ts';
import type { ResultadoReserva } from '@/lib/datos/agenda.ts';

interface Props {
  empresaSlug: string;
  slug: string;
  zona: string;
  ficha: string;
  dias: { dia: string; espacios: string[] }[];
  anterior: string | null;
  siguiente: string | null;
}

export function Reserva({ empresaSlug, slug, zona, ficha, dias, anterior, siguiente }: Props) {
  const [elegido, setElegido] = useState<string | null>(null);
  const [estado, enviar, pendiente] = useActionState<ResultadoReserva, FormData>(reservarPublico.bind(null, empresaSlug, slug), {});
  const hora = (iso: string) => new Intl.DateTimeFormat('es-EC', { timeZone: zona, timeStyle: 'short' }).format(new Date(iso));
  const nombreDia = (d: string) =>
    new Intl.DateTimeFormat('es-EC', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00Z`));
  const largo = (iso: string) => new Intl.DateTimeFormat('es-EC', { timeZone: zona, dateStyle: 'full', timeStyle: 'short' }).format(new Date(iso));

  if (estado.confirmada) {
    return (
      <div className="gracias" role="status">
        <h2>¡Listo, tu cita quedó reservada!</h2>
        <p>
          <strong>{estado.confirmada.cuando}</strong>
          {estado.confirmada.con && <> con {estado.confirmada.con}</>}.
        </p>
        {estado.confirmada.lugar && <p>Lugar: {estado.confirmada.lugar}</p>}
      </div>
    );
  }

  if (elegido) {
    return (
      <form
        className="formulario-publico"
        onSubmit={(e) => {
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          startTransition(() => enviar(datos));
        }}
      >
        <p className="elegido">
          {largo(elegido)}{' '}
          <button type="button" className="enlace" onClick={() => setElegido(null)}>
            Cambiar
          </button>
        </p>
        {estado.error && (
          <p className="error" role="alert">
            {estado.error}
          </p>
        )}
        <input type="hidden" name="inicio" value={elegido} />
        <input type="hidden" name="ficha" value={ficha} />
        <div className="trampa" aria-hidden="true">
          <label htmlFor="r-trampa">No llenar</label>
          <input id="r-trampa" name={CAMPO_TRAMPA} tabIndex={-1} autoComplete="off" />
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="r-nombres">Nombre *</label>
            <input id="r-nombres" name="nombres" required maxLength={120} autoComplete="given-name" />
          </div>
          <div className="campo">
            <label htmlFor="r-apellidos">Apellidos</label>
            <input id="r-apellidos" name="apellidos" maxLength={120} autoComplete="family-name" />
          </div>
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="r-email">Correo</label>
            <input id="r-email" name="email" type="email" maxLength={200} autoComplete="email" />
          </div>
          <div className="campo">
            <label htmlFor="r-telefono">Teléfono / WhatsApp</label>
            <input id="r-telefono" name="telefono" type="tel" maxLength={40} autoComplete="tel" />
          </div>
        </div>
        <p className="ayuda">Déjanos al menos uno de los dos para confirmarte.</p>
        <div className="campo">
          <label htmlFor="r-notas">¿Algo que debamos saber? (opcional)</label>
          <textarea id="r-notas" name="notas" rows={3} maxLength={1000} />
        </div>
        <button type="submit" disabled={pendiente}>
          {pendiente ? 'Reservando…' : 'Confirmar reserva'}
        </button>
      </form>
    );
  }

  const hay = dias.some((d) => d.espacios.length);
  return (
    <div className="horarios">
      <nav className="semana">
        {anterior ? <Link href={`?desde=${anterior}`}>← Antes</Link> : <span />}
        {siguiente ? <Link href={`?desde=${siguiente}`}>Después →</Link> : <span />}
      </nav>
      {!hay && <p className="vacio">No hay horarios libres en estos días. Prueba con los siguientes.</p>}
      {dias
        .filter((d) => d.espacios.length)
        .map((d) => (
          <section key={d.dia}>
            <h3>{nombreDia(d.dia)}</h3>
            <div className="espacios">
              {d.espacios.map((e) => (
                <button key={e} type="button" className="secundario" onClick={() => setElegido(e)}>
                  {hora(e)}
                </button>
              ))}
            </div>
          </section>
        ))}
      <p className="ayuda">Horarios en hora de {zona.split('/').pop()?.replace('_', ' ')}.</p>
    </div>
  );
}
