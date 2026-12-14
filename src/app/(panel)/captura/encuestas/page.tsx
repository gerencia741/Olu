import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarEncuestas } from '@/lib/datos/encuestas.ts';

export const dynamic = 'force-dynamic';

export default async function Encuestas() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const lista = await listarEncuestas(ctx);
  return (
    <>
      <div className="fila-acciones-arriba">
        <p className="tenue">Una pregunta por paso, con saltos según la respuesta y puntaje para calificar prospectos o medir satisfacción.</p>
        <Link href="/captura/encuestas/nueva" className="boton">
          Nueva encuesta
        </Link>
      </div>
      {lista.length === 0 ? (
        <p className="vacio panel">Todavía no hay encuestas.</p>
      ) : (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Encuesta</th>
                <th>Dirección</th>
                <th className="num">Preguntas</th>
                <th className="num">Respuestas</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((e) => (
                <tr key={e.id}>
                  <td>
                    <Link href={`/captura/encuestas/${e.id}`}>{e.nombre}</Link>
                  </td>
                  <td>
                    <code>{e.ruta}</code>
                  </td>
                  <td className="num">{e.preguntas}</td>
                  <td className="num">
                    <Link href={`/captura/encuestas/${e.id}/resultados`}>{e.respuestas}</Link>
                  </td>
                  <td>{e.activo ? <span className="etiqueta GANADA">Activa</span> : <span className="etiqueta">Desactivada</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
