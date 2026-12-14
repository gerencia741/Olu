import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { encuestaPublica } from '@/lib/datos/encuestas.ts';
import { fichaNueva } from '@/lib/datos/publico.ts';
import { EncuestaPublica } from '@/componentes/encuestas/EncuestaPublica.tsx';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ empresa: string; slug: string }>; searchParams: Promise<{ incrustado?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { empresa, slug } = await params;
  const e = await encuestaPublica(empresa, slug);
  return { title: e ? `${e.titulo} · ${e.empresa}` : 'No encontrada', robots: { index: false } };
}

export default async function PaginaEncuesta({ params, searchParams }: Props) {
  const { empresa, slug } = await params;
  const { incrustado } = await searchParams;
  const e = await encuestaPublica(empresa, slug);
  if (!e) notFound();
  return (
    <main className={`publico ${incrustado ? 'incrustado' : ''}`}>
      <div className="tarjeta-publica">
        {!incrustado && <p className="empresa-publica">{e.empresa}</p>}
        <EncuestaPublica e={e} ficha={fichaNueva()} />
      </div>
    </main>
  );
}
