'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface Enlace {
  href: string;
  texto: string;
}

export function Nav({ enlaces }: { enlaces: Enlace[] }) {
  const ruta = usePathname();

  return (
    <nav>
      {enlaces.map((e) => {
        const activo = e.href === '/' ? ruta === '/' : ruta.startsWith(e.href);
        return (
          <Link key={e.href} href={e.href} className={activo ? 'activo' : undefined}>
            {e.texto}
          </Link>
        );
      })}
    </nav>
  );
}
