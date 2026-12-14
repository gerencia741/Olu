import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { configuracionResenas } from '@/lib/datos/resenas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { guardarConfig } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function ConfigResenas() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const c = await configuracionResenas(ctx);
  return (
    <>
      <p className="miga">
        <Link href="/resenas">Reseñas</Link> / Configuración
      </p>
      <h1>Cómo se piden las reseñas</h1>
      <section className="panel relleno" style={{ maxWidth: 720 }}>
        <Formulario accion={guardarConfig}>
          <div className="campo">
            <label htmlFor="r-google">Enlace para escribir una reseña en Google</label>
            <input id="r-google" name="enlaceGoogle" defaultValue={c.enlaceGoogle} maxLength={500} placeholder="https://g.page/r/…/review" />
            <span className="ayuda">
              En tu Perfil de Empresa de Google, toca «Pedir reseñas» y copia el enlace. También sirve el Place ID del negocio (empieza con ChIJ).
            </span>
          </div>
          <div className="pareja">
            <div className="campo">
              <label htmlFor="r-umbral">Invitar a Google primero desde</label>
              <select id="r-umbral" name="umbral" defaultValue={c.umbral}>
                <option value={3}>3 estrellas</option>
                <option value={4}>4 estrellas</option>
                <option value={5}>5 estrellas</option>
              </select>
              <span className="ayuda">Por debajo, se le pide que cuente qué pasó y se crea una tarea para el responsable. Igual ve el enlace de Google.</span>
            </div>
            <div className="campo">
              <label htmlFor="r-dias">No volver a pedirle antes de</label>
              <input id="r-dias" name="diasEntre" type="number" min={0} max={730} defaultValue={c.diasEntre} />
              <span className="ayuda">Días. Evita pedirle a la misma persona cada vez que viene.</span>
            </div>
          </div>
          <div className="campo">
            <label htmlFor="r-mensaje">Mensaje</label>
            <textarea id="r-mensaje" name="mensaje" rows={3} maxLength={1000} defaultValue={c.mensaje} />
            <span className="ayuda">Con {'{{nombre}}'}, {'{{empresa}}'} y {'{{enlace_resena}}'} (obligatorio). Se usa al pedirla a mano y en las automatizaciones sin mensaje propio.</span>
          </div>
        </Formulario>
        <p className="nota">
          Google no permite pedir reseñas solo a los clientes contentos ni esconderles la opción a los demás. Por eso olú le ofrece Google a todos: a quien califica
          bajo, solo le pide antes que cuente qué pasó, para que el equipo lo resuelva.
        </p>
      </section>
    </>
  );
}
