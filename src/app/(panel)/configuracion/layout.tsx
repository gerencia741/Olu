import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { Pestanas } from '@/componentes/Pestanas.tsx';

export default async function LayoutConfiguracion({ children }: { children: React.ReactNode }) {
  const ctx = await exigirContexto();
  const enlaces = [];
  if (puede(ctx, 'CONFIGURAR')) {
    enlaces.push(
      { href: '/configuracion/campos', texto: 'Campos' },
      { href: '/configuracion/embudos', texto: 'Embudos' },
      { href: '/configuracion/roles', texto: 'Roles' },
      { href: '/configuracion/canales', texto: 'Canales' },
      { href: '/configuracion/modulos', texto: 'Módulos' },
      { href: '/configuracion/cobros', texto: 'Cobros' },
      { href: '/configuracion/ia', texto: 'IA' },
    );
  }
  if (puede(ctx, 'USUARIOS')) enlaces.push({ href: '/configuracion/usuarios', texto: 'Usuarios' });
  if (!enlaces.length) redirect('/');

  return (
    <>
      <h1>Configuración</h1>
      <p className="subtitulo">Así se adapta el CRM a lo que vende {ctx.empresa.nombre}.</p>
      <Suspense>
        <Pestanas enlaces={enlaces} />
      </Suspense>
      {children}
    </>
  );
}
