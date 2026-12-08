import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { datosNuevoContacto } from '@/lib/datos/contactos.ts';
import { FormularioContacto } from '../FormularioContacto.tsx';

export const dynamic = 'force-dynamic';

export default async function NuevoContacto() {
  const ctx = await exigirContexto();
  const { defs, responsables } = await datosNuevoContacto(ctx);
  return (
    <>
      <p className="miga"><Link href="/contactos">← Contactos</Link></p>
      <h1>Nuevo contacto</h1>
      <p className="subtitulo">Los campos adicionales los define la empresa en Configuración.</p>
      <FormularioContacto id={null} defs={defs} responsables={responsables} miMembresia={ctx.membresiaId} />
    </>
  );
}
