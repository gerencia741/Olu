import Link from 'next/link';
import { exigirAdminPlataforma } from '@/lib/datos/plataforma.ts';
import { Logotipo } from '@/componentes/Logo.tsx';

export const metadata = { title: 'Consola · olú' };

export default async function LayoutPlataforma({ children }: { children: React.ReactNode }) {
  const admin = await exigirAdminPlataforma();
  return (
    <div className="consola">
      <header className="barra-consola">
        <Logotipo alto={26} />
        <strong>Consola de la plataforma</strong>
        <nav>
          <Link href="/plataforma">Empresas</Link>
          <Link href="/plataforma/planes">Planes</Link>
          <Link href="/">Volver al CRM</Link>
        </nav>
        <span className="tenue">{admin.nombre}</span>
      </header>
      <main className="contenido">{children}</main>
    </div>
  );
}
