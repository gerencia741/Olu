import Link from 'next/link';
import { exigirModulo } from '@/lib/contexto.ts';
import { opcionesEmision } from '@/lib/datos/polizas.ts';
import { EmisionPoliza } from './EmisionPoliza.tsx';

export const dynamic = 'force-dynamic';

export default async function NuevaPoliza({
  searchParams,
}: {
  searchParams: Promise<{ contacto?: string; oportunidad?: string }>;
}) {
  const { contacto, oportunidad } = await searchParams;
  const ctx = await exigirModulo('SEGUROS');
  const o = await opcionesEmision(ctx, { contactoId: contacto, oportunidadId: oportunidad });

  return (
    <>
      <p className="miga">
        <Link href="/polizas">← Pólizas</Link>
      </p>
      <h1>Registrar póliza emitida</h1>
      <p className="subtitulo">
        Escribe los datos de la póliza y adjunta el PDF de emisión: el sistema lo lee para comprobar que coincidan.
      </p>
      {o.productos.length === 0 ? (
        <p className="vacio panel">
          Ningún producto tiene tabla de comisión todavía. Configúrala en <Link href="/productos">Productos</Link>{' '}
          (quien vea comisiones y edite el catálogo).
        </p>
      ) : (
        <EmisionPoliza opciones={o} moneda={ctx.empresa.moneda} />
      )}
    </>
  );
}
