import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarPaginas } from '@/lib/datos/captura.ts';
import { publicar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function Paginas() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const lista = await listarPaginas(ctx);
  return (
    <>
      <div className="fila-acciones-arriba">
        <p className="tenue">Una página sencilla para tus anuncios: encabezado, beneficios, un formulario o un botón para reservar.</p>
        <Link href="/captura/paginas/nueva" className="boton">
          Nueva página
        </Link>
      </div>
      {lista.length === 0 ? (
        <p className="vacio panel">Todavía no hay páginas.</p>
      ) : (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Página</th>
                <th>Dirección</th>
                <th className="num">Visitas</th>
                <th className="num">Respuestas</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/captura/paginas/${p.id}`}>{p.nombre}</Link>
                  </td>
                  <td>
                    <code>{p.ruta}</code>
                  </td>
                  <td className="num">{p.visitas}</td>
                  <td className="num">{p.envios}</td>
                  <td>
                    <form action={publicar.bind(null, p.id, !p.publicada)}>
                      <button type="submit" className={p.publicada ? 'interruptor encendido' : 'interruptor'} aria-pressed={p.publicada}>
                        {p.publicada ? 'Publicada' : 'Borrador'}
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
