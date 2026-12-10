import Link from 'next/link';
import type { VistaCita } from '@/lib/datos/agenda.ts';
import { ESTADOS_CITA } from '@/nucleo/agenda.ts';
import { utcALocal } from '@/nucleo/fechas.ts';
import { cambiarEstado } from './acciones.ts';
import { MoverCita } from './MoverCita.tsx';

function hora(f: Date, zona: string) {
  return new Intl.DateTimeFormat('es-EC', { timeZone: zona, timeStyle: 'short' }).format(f);
}

/** Citas con sus acciones. "conFecha" muestra el día (en la ficha del contacto). */
export function ListaCitas({
  citas,
  zona,
  verContacto = true,
  verResponsable = false,
  conFecha = false,
}: {
  citas: VistaCita[];
  zona: string;
  verContacto?: boolean;
  verResponsable?: boolean;
  conFecha?: boolean;
}) {
  const dia = (f: Date) => new Intl.DateTimeFormat('es-EC', { timeZone: zona, dateStyle: 'medium' }).format(f);
  return (
    <ul className="citas">
      {citas.map((c) => (
        <li key={c.id} className={`cita ${c.estado}`}>
          <div className="hora-cita">
            {conFecha && <span>{dia(c.inicio)}</span>}
            {hora(c.inicio, zona)}–{hora(c.fin, zona)}
          </div>
          <div className="cuerpo-cita">
            <strong>{c.titulo}</strong>
            {c.estado !== 'PROGRAMADA' && <span className={`etiqueta estado-cita-${c.estado}`}>{ESTADOS_CITA[c.estado]}</span>}
            {c.origen === 'RESERVA' && <span className="etiqueta">Reservada en línea</span>}
            <div className="tenue">
              {verContacto && <Link href={`/contactos/${c.contacto.id}`}>{c.contacto.nombre}</Link>}
              {verContacto && (verResponsable || c.lugar) && ' · '}
              {verResponsable && (c.responsable ?? 'Sin asignar')}
              {verResponsable && c.lugar && ' · '}
              {c.lugar}
            </div>
            {c.notas && <p className="notas-cita">{c.notas}</p>}
            <div className="acciones-cita">
              {c.estado === 'PROGRAMADA' ? (
                <>
                  <form action={cambiarEstado.bind(null, c.id, 'REALIZADA')}>
                    <button type="submit" className="enlace">Realizada</button>
                  </form>
                  <form action={cambiarEstado.bind(null, c.id, 'NO_ASISTIO')}>
                    <button type="submit" className="enlace">No asistió</button>
                  </form>
                  <form action={cambiarEstado.bind(null, c.id, 'CANCELADA')}>
                    <button type="submit" className="enlace peligro-texto">Cancelar</button>
                  </form>
                  <MoverCita id={c.id} actual={utcALocal(c.inicio, zona)} />
                </>
              ) : (
                <form action={cambiarEstado.bind(null, c.id, 'PROGRAMADA')}>
                  <button type="submit" className="enlace">Volver a programada</button>
                </form>
              )}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
