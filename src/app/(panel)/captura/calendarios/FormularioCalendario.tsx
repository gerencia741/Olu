import { Formulario } from '@/componentes/Formulario.tsx';
import { DIAS_SEMANA, type Horario } from '@/nucleo/agenda.ts';
import { guardarCal } from '../acciones.ts';

export interface DatosCalendario {
  nombre: string;
  slug: string;
  descripcion: string | null;
  lugar: string | null;
  duracionMin: number;
  margenMin: number;
  avisoHoras: number;
  diasAdelante: number;
  personas: string[];
  horario: Horario;
  activo: boolean;
}

// Lunes primero, domingo al final.
const ORDEN = [1, 2, 3, 4, 5, 6, 0];

export function FormularioCalendario({
  id,
  c,
  personas,
}: {
  id: string | null;
  c: DatosCalendario;
  personas: { id: string; nombre: string; calendario?: string | null }[];
}) {
  return (
    <Formulario accion={guardarCal.bind(null, id)} boton={id ? 'Guardar' : 'Crear calendario'}>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="cal-nombre">Nombre (lo ve el cliente)</label>
          <input id="cal-nombre" name="nombre" defaultValue={c.nombre} required maxLength={120} placeholder="Asesoría inicial" />
        </div>
        <div className="campo">
          <label htmlFor="cal-slug">Dirección</label>
          <input id="cal-slug" name="slug" defaultValue={c.slug} maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" placeholder="se arma del nombre" />
          <span className="ayuda">Minúsculas, números y guiones.</span>
        </div>
      </div>
      <div className="campo">
        <label htmlFor="cal-descripcion">Descripción</label>
        <textarea id="cal-descripcion" name="descripcion" rows={2} defaultValue={c.descripcion ?? ''} maxLength={1000} />
      </div>
      <div className="campo">
        <label htmlFor="cal-lugar">Lugar o enlace de videollamada</label>
        <input id="cal-lugar" name="lugar" defaultValue={c.lugar ?? ''} maxLength={300} placeholder="Av. Amazonas N35, oficina 4 · o https://meet.google.com/…" />
      </div>
      <div className="pareja cuatro">
        <div className="campo">
          <label htmlFor="cal-duracion">Duración (min)</label>
          <input id="cal-duracion" name="duracionMin" type="number" min={5} max={480} defaultValue={c.duracionMin} required />
        </div>
        <div className="campo">
          <label htmlFor="cal-margen">Margen entre citas (min)</label>
          <input id="cal-margen" name="margenMin" type="number" min={0} max={120} defaultValue={c.margenMin} required />
        </div>
        <div className="campo">
          <label htmlFor="cal-aviso">Anticipación mínima (h)</label>
          <input id="cal-aviso" name="avisoHoras" type="number" min={0} max={720} defaultValue={c.avisoHoras} required />
        </div>
        <div className="campo">
          <label htmlFor="cal-dias">Reservar hasta (días)</label>
          <input id="cal-dias" name="diasAdelante" type="number" min={1} max={365} defaultValue={c.diasAdelante} required />
        </div>
      </div>

      <fieldset className="personas">
        <legend>Quién atiende</legend>
        {personas.map((p) => (
          <label key={p.id} className="casilla-texto">
            <input type="checkbox" name="personas" value={p.id} defaultChecked={c.personas.includes(p.id)} />
            {p.nombre}
            {p.calendario && <span className="tenue"> · {p.calendario}</span>}
          </label>
        ))}
        <p className="ayuda">
          Cada reserva va a alguien libre a esa hora; si hay varios, al que tenga menos citas ese día. Si alguien conectó su Google Calendar u
          Outlook (Agenda → Mi calendario), lo que tiene ocupado allá tampoco se ofrece.
        </p>
      </fieldset>

      <fieldset className="horario">
        <legend>Horario de atención</legend>
        <table>
          <tbody>
            {ORDEN.map((d) => {
              const tramos = c.horario[String(d)] ?? [];
              return (
                <tr key={d}>
                  <th scope="row">
                    <label className="casilla-texto">
                      <input type="checkbox" name={`h${d}-activo`} value="1" defaultChecked={tramos.length > 0} />
                      {DIAS_SEMANA[d]}
                    </label>
                  </th>
                  {[0, 1].map((t) => (
                    <td key={t}>
                      <input
                        type="time"
                        name={`h${d}-${t}-desde`}
                        defaultValue={tramos[t]?.[0] ?? (t === 0 && !tramos.length ? '09:00' : '')}
                        aria-label={`${DIAS_SEMANA[d]}, ${t === 0 ? 'primer' : 'segundo'} horario, desde`}
                      />
                      <span aria-hidden> a </span>
                      <input
                        type="time"
                        name={`h${d}-${t}-hasta`}
                        defaultValue={tramos[t]?.[1] ?? (t === 0 && !tramos.length ? '17:00' : '')}
                        aria-label={`${DIAS_SEMANA[d]}, ${t === 0 ? 'primer' : 'segundo'} horario, hasta`}
                      />
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="ayuda">Hora de la empresa. El segundo horario es opcional (por ejemplo, después del almuerzo).</p>
      </fieldset>

      <label className="casilla-texto">
        <input type="checkbox" name="activo" value="1" defaultChecked={c.activo} />
        Recibe reservas
      </label>
    </Formulario>
  );
}
