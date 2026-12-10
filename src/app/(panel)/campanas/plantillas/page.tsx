import Link from 'next/link';
import { redirect } from 'next/navigation';
import { exigirPermiso, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { listarPlantillasCorreo } from '@/lib/datos/plantillas-correo.ts';
import { INICIALES } from '@/correo/diseno.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { crear } from './acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PlantillasCorreo() {
  const ctx = await exigirPermiso('CAMPANAS');
  if (!tieneAutomatizaciones(ctx)) redirect('/campanas');
  const lista = await listarPlantillasCorreo(ctx);

  return (
    <>
      <p className="miga">
        <Link href="/campanas">← Campañas</Link>
      </p>
      <h1>Correos con diseño</h1>
      <p className="subtitulo">
        Arma el correo por bloques —títulos, textos, botones, imágenes— y úsalo en campañas o en el paso «Enviar mensaje» de una
        automatización.
      </p>

      {lista.length > 0 && (
        <div className="panel">
          <table>
            <thead>
              <tr>
                <th>Nombre</th>
                <th>Asunto</th>
                <th>Campañas</th>
                <th>Cambiada</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/campanas/plantillas/${p.id}`}>{p.nombre}</Link>
                  </td>
                  <td>{p.asunto || <span className="nota">—</span>}</td>
                  <td>{p._count.campanas}</td>
                  <td>
                    {mostrarFechaHora(p.actualizadoEn, ctx.empresa.zonaHoraria)}
                    {p.autor && <div className="nota">creada por {p.autor.usuario.nombre}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2>Crear una</h2>
      <div className="iniciales-correo">
        {INICIALES.map((i) => (
          <form key={i.clave} action={crear} className="tarjeta">
            <input type="hidden" name="inicial" value={i.clave} />
            <div className="rotulo">{i.nombre}</div>
            <p className="nota">{i.descripcion}</p>
            <button type="submit" className="secundario">
              Empezar con esta
            </button>
          </form>
        ))}
      </div>
    </>
  );
}
