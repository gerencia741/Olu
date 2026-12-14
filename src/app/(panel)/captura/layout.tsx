import { Suspense } from 'react';
import { exigirPermiso } from '@/lib/contexto.ts';
import { Pestanas } from '@/componentes/Pestanas.tsx';

export default async function LayoutCaptura({ children }: { children: React.ReactNode }) {
  await exigirPermiso('CONFIGURAR');
  return (
    <>
      <h1>Captura</h1>
      <p className="subtitulo">Formularios, encuestas, páginas y calendarios de reserva: por donde llegan clientes nuevos sin que nadie los escriba a mano.</p>
      <Suspense>
        <Pestanas
          enlaces={[
            { href: '/captura/formularios', texto: 'Formularios' },
            { href: '/captura/encuestas', texto: 'Encuestas' },
            { href: '/captura/paginas', texto: 'Páginas' },
            { href: '/captura/calendarios', texto: 'Calendarios de reserva' },
          ]}
        />
      </Suspense>
      {children}
    </>
  );
}
