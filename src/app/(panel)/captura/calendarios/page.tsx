import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarCalendarios } from '@/lib/datos/agenda.ts';

export const dynamic = 'force-dynamic';

export default async function Calendarios() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const lista = await listarCalendarios(ctx);
  return (
    <>
      <div className="fila-acciones-arriba">
        <p className="tenue">Comparte el enlace y tus clientes eligen un horario libre. La cita cae en la agenda de quien atiende.</p>
        <Link href="/captura/calendarios/nuevo" className="boton">
          Nuevo calendario
        </Link>
      </div>
      {lista.length === 0 ? (
        <p className="vacio panel">Todavía no hay calendarios de reserva.</p>
      ) : (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Calendario</th>
                <th>Dirección</th>
                <th className="num">Duración</th>
                <th className="num">Atienden</th>
                <th className="num">Próximas citas</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/captura/calendarios/${c.id}`}>{c.nombre}</Link>
                  </td>
                  <td>
                    <code>{c.ruta}</code>
                  </td>
                  <td className="num">{c.duracionMin} min</td>
                  <td className="num">{c.personas}</td>
                  <td className="num">{c.proximas}</td>
                  <td>{c.activo ? <span className="etiqueta GANADA">Recibe reservas</span> : <span className="etiqueta">Desactivado</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
