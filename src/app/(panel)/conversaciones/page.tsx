import { exigirContexto } from '@/lib/contexto.ts';
import { listarConversaciones, type Filtro } from '@/lib/datos/conversaciones.ts';
import { Bandeja } from './Bandeja.tsx';
import { Encabezado, filtroDe } from './Encabezado.tsx';
import { Refresco } from './Refresco.tsx';

export const dynamic = 'force-dynamic';

export default async function PaginaConversaciones({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const ctx = await exigirContexto();
  const filtro: Filtro = filtroDe((await searchParams).ver);
  const filas = await listarConversaciones(ctx, filtro);

  return (
    <>
      <Encabezado />
      <div className="bandeja">
        <Bandeja filas={filas} filtro={filtro} zona={ctx.empresa.zonaHoraria} />
        <section className="hilo vacio-hilo">
          <p>Elige una conversación para leerla y responder.</p>
        </section>
      </div>
      <Refresco />
    </>
  );
}
