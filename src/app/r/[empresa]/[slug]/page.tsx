import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { calendarioPublico } from '@/lib/datos/agenda.ts';
import { fichaNueva } from '@/lib/datos/publico.ts';
import { Reserva } from '@/componentes/captura/Reserva.tsx';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ empresa: string; slug: string }>; searchParams: Promise<{ desde?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { empresa, slug } = await params;
  const d = await calendarioPublico(empresa, slug);
  return { title: d ? `${d.calendario.nombre} · ${d.empresa.nombre}` : 'No encontrado', robots: { index: false } };
}

export default async function PaginaReserva({ params, searchParams }: Props) {
  const { empresa, slug } = await params;
  const { desde } = await searchParams;
  const d = await calendarioPublico(empresa, slug, desde);
  if (!d) notFound();
  return (
    <main className="publico">
      <div className="tarjeta-publica ancha">
        <p className="empresa-publica">{d.empresa.nombre}</p>
        <h1>{d.calendario.nombre}</h1>
        <p className="tenue">
          {d.calendario.duracionMin} min{d.calendario.lugar ? ` · ${d.calendario.lugar}` : ''}
        </p>
        {d.calendario.descripcion && <p className="intro">{d.calendario.descripcion}</p>}
        <Reserva
          empresaSlug={empresa}
          slug={slug}
          zona={d.empresa.zona}
          ficha={fichaNueva()}
          dias={d.dias}
          anterior={d.anterior}
          siguiente={d.siguiente}
        />
      </div>
    </main>
  );
}
