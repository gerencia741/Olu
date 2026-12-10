import { exigirAdminPlataforma, planesPlataforma } from '@/lib/datos/plataforma.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function ConsolaPlanes() {
  const planes = await planesPlataforma(await exigirAdminPlataforma());
  return (
    <>
      <h1>Planes</h1>
      <p className="subtitulo">
        Lo que se ofrece en /precios y en el alta. El cobro lo hace el precio recurrente de Stripe (price_…), mensual y por
        unidad: créalo en Stripe con el mismo monto y pega aquí su id.
      </p>
      <ul className="planes-consola">
        {planes.map((p) => (
          <li key={p.id} className="panel">
            <h2>
              {p.codigo} <small className="tenue">· {p._count.suscripciones} empresa{p._count.suscripciones === 1 ? '' : 's'}</small>
            </h2>
            <Formulario accion={guardar.bind(null, p.id)}>
              <div className="pareja">
                <div className="campo">
                  <label htmlFor={`nombre-${p.id}`}>Nombre</label>
                  <input id={`nombre-${p.id}`} name="nombre" defaultValue={p.nombre} required />
                </div>
                <div className="campo">
                  <label htmlFor={`precio-${p.id}`}>USD por usuario al mes</label>
                  <input id={`precio-${p.id}`} name="precio" inputMode="decimal" defaultValue={(p.precioUsuario / 100).toFixed(2)} required />
                </div>
              </div>
              <div className="campo">
                <label htmlFor={`descripcion-${p.id}`}>Descripción</label>
                <input id={`descripcion-${p.id}`} name="descripcion" defaultValue={p.descripcion} />
              </div>
              <div className="pareja">
                <div className="campo">
                  <label htmlFor={`max-${p.id}`}>Tope de usuarios</label>
                  <input id={`max-${p.id}`} name="maxUsuarios" inputMode="numeric" defaultValue={p.maxUsuarios ?? ''} placeholder="Sin tope" />
                </div>
                <div className="campo">
                  <label htmlFor={`stripe-${p.id}`}>Precio en Stripe</label>
                  <input id={`stripe-${p.id}`} name="stripePriceId" defaultValue={p.stripePriceId ?? ''} placeholder="price_…" />
                </div>
              </div>
              <div className="opciones">
                <label className="opcion">
                  <input type="checkbox" name="automatizaciones" value="si" defaultChecked={p.automatizaciones} /> Automatizaciones y campañas
                </label>
                <label className="opcion">
                  <input type="checkbox" name="modulos" value="si" defaultChecked={p.modulos} /> Módulos por industria
                </label>
                <label className="opcion">
                  <input type="checkbox" name="publico" value="si" defaultChecked={p.publico} /> Se ofrece al público
                </label>
              </div>
            </Formulario>
          </li>
        ))}
      </ul>
    </>
  );
}
