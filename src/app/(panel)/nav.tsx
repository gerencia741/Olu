'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

export interface Enlace {
  href: string;
  texto: string;
  /** Numero junto al enlace (por ejemplo, tareas pendientes). */
  cuenta?: number;
  /** Pinta la cuenta en rojo (hay tareas vencidas). */
  alerta?: boolean;
  /** Lo que lee un lector de pantalla para la cuenta. */
  descripcion?: string;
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
            {!!e.cuenta && (
              <span className={`cuenta-nav ${e.alerta ? 'alerta' : ''}`} aria-label={e.descripcion ?? `${e.cuenta} pendientes${e.alerta ? ', hay vencidas' : ''}`}>
                {e.cuenta}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
