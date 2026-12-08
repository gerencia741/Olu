'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

/** Pestañas que se marcan solas segun la ruta (y el query, si el enlace lo trae). */
export function Pestanas({ enlaces }: { enlaces: { href: string; texto: string }[] }) {
  const ruta = usePathname();
  const query = useSearchParams().toString();
  const actual = query ? `${ruta}?${query}` : ruta;

  // Gana el enlace mas especifico que coincida.
  const activo = enlaces
    .filter((e) => actual === e.href || actual.startsWith(e.href.includes('?') ? e.href : `${e.href}`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav className="pestanas">
      {enlaces.map((e) => (
        <Link key={e.href} href={e.href} className={e.href === activo ? 'activo' : undefined}>
          {e.texto}
        </Link>
      ))}
    </nav>
  );
}
