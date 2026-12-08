import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { datosNuevaOportunidad } from '@/lib/datos/oportunidades.ts';
import { FormularioOportunidad } from '../FormularioOportunidad.tsx';

export const dynamic = 'force-dynamic';

export default async function NuevaOportunidad({
  searchParams,
}: {
  searchParams: Promise<{ contacto?: string; embudo?: string }>;
}) {
  const { contacto, embudo } = await searchParams;
  const ctx = await exigirContexto();
  const d = await datosNuevaOportunidad(ctx);
  const embudoInicial = d.embudos.find((e) => e.id === embudo) ?? d.embudos[0];
  // Si se crea desde un contacto, la oportunidad queda a cargo de su responsable.
  const dueno = d.contactos.find((c) => c.id === contacto)?.propietarioId;
  const responsable = d.responsables.some((r) => r.id === dueno) ? dueno : ctx.membresiaId;

  return (
    <>
      <p className="miga"><Link href="/oportunidades">← Oportunidades</Link></p>
      <h1>Nueva oportunidad</h1>
      {d.contactos.length === 0 ? (
        <p className="aviso">
          Primero necesitas un contacto. <Link href="/contactos/nuevo">Crear contacto</Link>
        </p>
      ) : (
        <FormularioOportunidad
          id={null}
          moneda={ctx.empresa.moneda}
          miMembresia={ctx.membresiaId}
          {...d}
          inicial={{ contactoId: contacto, etapaId: embudoInicial?.etapas[0]?.id, propietarioId: responsable }}
        />
      )}
    </>
  );
}
