import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { tablero } from '@/lib/datos/oportunidades.ts';
import { Tablero } from './Tablero.tsx';

export const dynamic = 'force-dynamic';

export default async function PaginaOportunidades({ searchParams }: { searchParams: Promise<{ embudo?: string }> }) {
  const { embudo } = await searchParams;
  const ctx = await exigirContexto();
  const { embudos, actual, columnas } = await tablero(ctx, embudo);

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Oportunidades</h1>
          <p className="subtitulo">Arrastra una tarjeta para cambiarla de etapa.</p>
        </div>
        <Link href={`/oportunidades/nueva${actual ? `?embudo=${actual.id}` : ''}`} className="boton">
          Nueva oportunidad
        </Link>
      </div>

      {embudos.length > 1 && (
        <nav className="pestanas">
          {embudos.map((e) => (
            <Link key={e.id} href={`/oportunidades?embudo=${e.id}`} className={e.id === actual?.id ? 'activo' : undefined}>
              {e.nombre}
            </Link>
          ))}
        </nav>
      )}

      {actual ? (
        <Tablero columnas={columnas} moneda={ctx.empresa.moneda} />
      ) : (
        <p className="vacio">No hay embudos. Crea uno en Configuración.</p>
      )}
    </>
  );
}
