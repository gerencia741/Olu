import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { formularioPublico } from '@/lib/datos/captura.ts';
import { fichaNueva } from '@/lib/datos/publico.ts';
import { FormularioPublico } from '@/componentes/captura/FormularioPublico.tsx';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ empresa: string; slug: string }>; searchParams: Promise<{ incrustado?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { empresa, slug } = await params;
  const d = await formularioPublico(empresa, slug);
  return { title: d ? `${d.formulario.titulo} · ${d.empresa}` : 'No encontrado', robots: { index: false } };
}

export default async function PaginaFormulario({ params, searchParams }: Props) {
  const { empresa, slug } = await params;
  const { incrustado } = await searchParams;
  const d = await formularioPublico(empresa, slug);
  if (!d) notFound();
  return (
    <main className={`publico ${incrustado ? 'incrustado' : ''}`}>
      <div className="tarjeta-publica">
        {!incrustado && <p className="empresa-publica">{d.empresa}</p>}
        <FormularioPublico f={d.formulario} ficha={fichaNueva()} />
      </div>
    </main>
  );
}
