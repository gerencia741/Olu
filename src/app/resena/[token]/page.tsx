import { leerSesion } from '@/lib/sesion.ts';
import { leerResenaPublica } from '@/lib/datos/resenas-publico.ts';
import { ESTRELLAS } from '@/resenas/reglas.ts';
import { dejarComentario, elegirEstrellas } from './acciones.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Tu opinión', robots: { index: false }, referrer: 'no-referrer' };

export default async function Resena({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ gracias?: string }> }) {
  const { token } = await params;
  const { gracias } = await searchParams;
  const r = await leerResenaPublica(token, !(await leerSesion()));
  if (!r) {
    return (
      <main className="acceso">
        <div className="caja">
          <h1>Enlace no válido</h1>
          <p className="error">No encontramos este enlace. Revisa que esté completo.</p>
        </div>
      </main>
    );
  }
  const google = `/resena/${token}/google`;

  return (
    <main className="acceso">
      <div className="caja resena-publica">
        <p className="tenue">{r.empresa}</p>
        {r.estrellas === null ? (
          <>
            <h1>Hola {r.nombre}, ¿cómo te fue con nosotros?</h1>
            <p>Toca las estrellas: 1 es muy mala y 5, excelente.</p>
            <form action={elegirEstrellas.bind(null, token)} className="estrellas-elegir">
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} type="submit" name="estrellas" value={n} className="estrella" aria-label={`${n} estrella${n === 1 ? '' : 's'}: ${ESTRELLAS[n]}`} title={ESTRELLAS[n]}>
                  <span aria-hidden="true">★</span>
                  <small>{n}</small>
                </button>
              ))}
            </form>
          </>
        ) : (
          <>
            <p className="estrellas-dadas" aria-label={`Calificaste con ${r.estrellas} de 5`}>
              {'★'.repeat(r.estrellas)}
              <span className="tenue">{'★'.repeat(5 - r.estrellas)}</span>
            </p>
            {r.baja ? (
              <>
                <h1>Gracias por decírnoslo, {r.nombre}</h1>
                {r.comentario || gracias ? (
                  <p>Recibimos tu comentario. Alguien de {r.empresa} se va a comunicar contigo para resolverlo.</p>
                ) : (
                  <p>Queremos arreglarlo. ¿Nos cuentas qué pasó? Lo lee directamente el equipo.</p>
                )}
              </>
            ) : (
              <>
                <h1>¡Gracias, {r.nombre}!</h1>
                {r.hayGoogle && <p>Nos ayudarías mucho contándolo en Google: a otras personas les sirve para decidir.</p>}
                {r.hayGoogle && (
                  <a className="boton" href={google} rel="noopener noreferrer">
                    Publicar mi reseña en Google
                  </a>
                )}
              </>
            )}

            {!(r.baja && (r.comentario || gracias)) && (
              <form action={dejarComentario.bind(null, token)} className="formulario">
                <div className="campo">
                  <label htmlFor="r-comentario">{r.baja ? 'Qué pasó' : r.comentario ? 'Tu comentario' : '¿Algo más que quieras contarnos? (opcional)'}</label>
                  <textarea id="r-comentario" name="comentario" rows={4} maxLength={2000} defaultValue={r.comentario ?? ''} required />
                </div>
                <button type="submit" className={r.baja ? undefined : 'secundario'}>
                  {r.comentario ? 'Guardar cambios' : 'Enviar'}
                </button>
                {gracias && !r.baja && <p className="aviso">¡Gracias! Lo recibimos.</p>}
              </form>
            )}

            {r.baja && r.hayGoogle && (
              <p className="tenue resena-google-baja">
                Si lo prefieres, también puedes <a href={google} rel="noopener noreferrer">publicar tu opinión en Google</a>.
              </p>
            )}
          </>
        )}
        <p className="pie-acceso">Enviado con olú</p>
      </div>
    </main>
  );
}
