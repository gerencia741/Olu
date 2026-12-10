import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarFormularios } from '@/lib/datos/captura.ts';

export const dynamic = 'force-dynamic';

export default async function Formularios() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const lista = await listarFormularios(ctx);
  return (
    <>
      <div className="fila-acciones-arriba">
        <p className="tenue">Cada respuesta crea o completa un contacto y puede disparar una automatización.</p>
        <Link href="/captura/formularios/nuevo" className="boton">
          Nuevo formulario
        </Link>
      </div>
      {lista.length === 0 ? (
        <p className="vacio panel">Todavía no hay formularios.</p>
      ) : (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Formulario</th>
                <th>Dirección</th>
                <th className="num">Respuestas</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((f) => (
                <tr key={f.id}>
                  <td>
                    <Link href={`/captura/formularios/${f.id}`}>{f.nombre}</Link>
                  </td>
                  <td>
                    <code>{f.ruta}</code>
                  </td>
                  <td className="num">{f.envios}</td>
                  <td>{f.activo ? <span className="etiqueta GANADA">Activo</span> : <span className="etiqueta">Desactivado</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
