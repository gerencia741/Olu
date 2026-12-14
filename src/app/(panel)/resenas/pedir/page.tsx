import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { datosPedir } from '@/lib/datos/resenas.ts';
import { fechaEn } from '@/lib/formato.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { pedir } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function PedirResena({ searchParams }: { searchParams: Promise<{ contacto?: string }> }) {
  const ctx = await exigirContexto();
  const { contacto } = await searchParams;
  const d = contacto ? await datosPedir(ctx, contacto) : null;
  if (!d) notFound();
  const nombre = `${d.contacto.nombres} ${d.contacto.apellidos}`.trim();

  return (
    <>
      <p className="miga">
        <Link href={`/contactos/${d.contacto.id}`}>{nombre}</Link> / Pedir reseña
      </p>
      <h1>Pedirle una reseña a {nombre}</h1>
      {d.ultima && (
        <p className={d.faltanDias ? 'aviso' : 'nota'}>
          La última vez se le pidió el {fechaEn(d.ultima.creadoEn, ctx.empresa.zonaHoraria)}
          {d.ultima.estrellas ? ` y calificó con ${d.ultima.estrellas} ★` : ' y no respondió'}.
          {d.faltanDias > 0 && ` Según la configuración, se le puede volver a pedir en ${d.faltanDias} días.`}
        </p>
      )}
      <section className="panel relleno" style={{ maxWidth: 640 }}>
        <Formulario accion={pedir.bind(null, d.contacto.id)} boton="Pedir reseña">
          <div className="campo">
            <label htmlFor="p-canal">Por</label>
            <select id="p-canal" name="canalId" defaultValue={d.canales[0]?.id ?? ''}>
              {d.canales.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nombre}
                </option>
              ))}
              <option value="">Solo crear el enlace (lo copio y lo mando yo)</option>
            </select>
          </div>
          <div className="campo">
            <label htmlFor="p-texto">Mensaje</label>
            <textarea id="p-texto" name="texto" rows={4} maxLength={1000} defaultValue={d.config.mensaje} />
            <span className="ayuda">{'{{enlace_resena}}'} se cambia por el enlace; {'{{nombre}}'} y {'{{empresa}}'}, por sus datos.</span>
          </div>
          {d.faltanDias > 0 && (
            <label className="casilla-texto">
              <input type="checkbox" name="forzar" value="si" /> Pedir igual
            </label>
          )}
        </Formulario>
      </section>
    </>
  );
}
