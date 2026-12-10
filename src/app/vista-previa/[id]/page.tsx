import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { vistaPreviaPagina } from '@/lib/datos/captura.ts';
import { fichaNueva } from '@/lib/datos/publico.ts';
import { VistaPagina } from '@/componentes/captura/VistaPagina.tsx';

export const dynamic = 'force-dynamic';

export default async function VistaPrevia({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const ctx = await exigirPermiso('CONFIGURAR');
  const p = await vistaPreviaPagina(ctx, id);
  if (!p) notFound();
  return (
    <main className="publico sin-fondo vista-previa">
      <p className="aviso">Vista previa. Los formularios funcionan de verdad: lo que envíes crea un contacto.</p>
      <VistaPagina p={p} ficha={fichaNueva()} paginaId={null} />
    </main>
  );
}
