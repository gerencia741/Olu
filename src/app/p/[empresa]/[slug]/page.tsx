import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { paginaPublica } from '@/lib/datos/captura.ts';
import { fichaNueva } from '@/lib/datos/publico.ts';
import { VistaPagina } from '@/componentes/captura/VistaPagina.tsx';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ empresa: string; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { empresa, slug } = await params;
  const p = await paginaPublica(empresa, slug, false);
  return { title: p ? p.titulo : 'No encontrado' };
}

export default async function PaginaPublica({ params }: Props) {
  const { empresa, slug } = await params;
  const p = await paginaPublica(empresa, slug, true);
  if (!p) notFound();
  return (
    <main className="publico sin-fondo">
      <VistaPagina p={p} ficha={fichaNueva()} paginaId={p.id} />
    </main>
  );
}
