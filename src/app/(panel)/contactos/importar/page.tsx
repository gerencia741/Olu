import Link from 'next/link';
import { exigirPermiso, enEmpresa, puede } from '@/lib/contexto.ts';
import { definicionesVisibles, responsablesAsignables } from '@/lib/datos/comun.ts';
import { listarImportaciones } from '@/lib/datos/importar.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { Importador } from './Importador.tsx';
import { BotonConfirmar } from '@/componentes/BotonConfirmar.tsx';
import { deshacer, importarArchivo, revisarArchivo } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PaginaImportar() {
  const ctx = await exigirPermiso('IMPORTAR');
  const [{ defs, responsables }, historial] = await Promise.all([
    enEmpresa(ctx, async (tx) => ({
      defs: (await definicionesVisibles(ctx, tx, 'CONTACTO')).map((d) => ({ clave: d.clave, etiqueta: d.etiqueta })),
      responsables: await responsablesAsignables(ctx, tx),
    })),
    listarImportaciones(ctx),
  ]);
  const puedeDeshacer = puede(ctx, 'ELIMINAR');

  return (
    <>
      <p className="miga">
        <Link href="/contactos">← Contactos</Link>
      </p>
      <h1>Importar contactos</h1>
      <p className="subtitulo">
        Trae tu base desde Excel u otro CRM. Los que ya existen (mismo correo o teléfono) no se duplican.
      </p>
      <Importador defs={defs} responsables={responsables} miId={ctx.membresiaId} revisar={revisarArchivo} importar={importarArchivo} />

      {historial.length > 0 && (
        <>
          <h2>Importaciones anteriores</h2>
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Archivo</th>
                  <th>Fecha</th>
                  <th className="num">Nuevos</th>
                  <th className="num">Completados</th>
                  <th className="num">No entraron</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {historial.map((h) => (
                  <tr key={h.id}>
                    <td>
                      {h.archivo}
                      {h.autor && <div className="tenue">por {h.autor}</div>}
                    </td>
                    <td className="tenue">{mostrarFechaHora(h.creadoEn, ctx.empresa.zonaHoraria)}</td>
                    <td className="num">{h.creados}</td>
                    <td className="num">{h.actualizados}</td>
                    <td className="num">{h.omitidos}</td>
                    <td>
                      {h.deshechaEn ? (
                        <span className="tenue">Deshecha</span>
                      ) : (
                        puedeDeshacer &&
                        h.quedan > 0 && (
                          <form action={deshacer.bind(null, h.id)}>
                            <BotonConfirmar
                              className="enlace"
                              title="Borra los contactos que creó (no los que completó)"
                              pregunta={`¿Borrar los ${h.quedan} contactos que creó esta importación? Los que tienen pólizas se quedan. No se puede deshacer.`}
                            >
                              Deshacer ({h.quedan})
                            </BotonConfirmar>
                          </form>
                        )
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </>
  );
}
