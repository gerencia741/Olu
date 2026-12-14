import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarContrato } from '@/lib/datos/contratos.ts';
import { diaLocal } from '@/nucleo/fechas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { AyudaTexto } from '../../AyudaTexto.tsx';
import { guardar } from '../../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function EditarContrato({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('CONTRATOS');
  const { id } = await params;
  const c = await cargarContrato(ctx, id);
  if (!c) notFound();
  if (c.estado !== 'BORRADOR') redirect(`/contratos/${id}`);
  const zona = ctx.empresa.zonaHoraria;
  const manana = diaLocal(new Date(Date.now() + 86_400_000), zona);

  return (
    <>
      <p className="miga">
        <Link href="/contratos">Contratos</Link> / <Link href={`/contratos/${c.id}`}>{c.numeroVisible}</Link> / Editar
      </p>
      <h1>
        Editar {c.numeroVisible} <span className="tenue">· {`${c.contacto.nombres} ${c.contacto.apellidos}`.trim()}</span>
      </h1>
      {c.faltan.length > 0 && (
        <p className="aviso" role="status">
          Faltan datos: {c.faltan.join(', ')}. Escríbelos en el texto antes de mandarlo.
        </p>
      )}
      <section className="panel relleno">
        <Formulario accion={guardar.bind(null, c.id)} boton="Guardar y ver">
          <div className="campo">
            <label htmlFor="c-titulo">Título</label>
            <input id="c-titulo" name="titulo" defaultValue={c.titulo} maxLength={200} required />
          </div>
          <div className="campo">
            <label htmlFor="c-cuerpo">Texto del contrato</label>
            <textarea id="c-cuerpo" name="cuerpo" defaultValue={c.cuerpo} rows={26} className="editor-contrato" required />
            <AyudaTexto campos={[]} conVariables={false} />
          </div>
          <div className="campo" style={{ maxWidth: 260 }}>
            <label htmlFor="c-vence">Firmar hasta (opcional)</label>
            <input id="c-vence" name="venceEn" type="date" min={manana} defaultValue={c.venceEn ? diaLocal(c.venceEn, zona) : ''} />
            <span className="ayuda">Vacío: usa el plazo de la plantilla, contado desde que lo mandas.</span>
          </div>
        </Formulario>
      </section>
    </>
  );
}
