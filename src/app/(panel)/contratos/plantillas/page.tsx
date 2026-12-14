import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarPlantillas } from '@/lib/datos/contratos.ts';
import { fechaEn } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

export default async function PlantillasContrato() {
  const ctx = await exigirPermiso('CONTRATOS');
  const plantillas = await listarPlantillas(ctx);

  return (
    <>
      <p className="miga">
        <Link href="/contratos">Contratos</Link> / Plantillas
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>Plantillas de contrato</h1>
          <p className="subtitulo">El texto base de tus contratos. Los datos del cliente se llenan solos al crear cada uno.</p>
        </div>
        <Link className="boton" href="/contratos/plantillas/nueva">
          Nueva plantilla
        </Link>
      </div>
      {plantillas.length === 0 ? (
        <p className="vacio panel">
          Todavía no hay plantillas. <Link href="/contratos/plantillas/nueva">Crea la primera</Link>: arranca con un ejemplo que puedes adaptar.
        </p>
      ) : (
        <table className="tabla panel">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Título del contrato</th>
              <th>Plazo para firmar</th>
              <th className="num">Contratos</th>
              <th>Actualizada</th>
            </tr>
          </thead>
          <tbody>
            {plantillas.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/contratos/plantillas/${p.id}`}>{p.nombre}</Link> {!p.activo && <span className="tenue">(no se ofrece)</span>}
                </td>
                <td>{p.titulo || <span className="tenue">—</span>}</td>
                <td>{p.diasParaFirmar ? `${p.diasParaFirmar} días` : <span className="tenue">Sin plazo</span>}</td>
                <td className="num">{p._count.contratos}</td>
                <td>{fechaEn(p.actualizadoEn, ctx.empresa.zonaHoraria)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
