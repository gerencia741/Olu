import Link from 'next/link';
import { fichaNueva } from '@/lib/datos/publico.ts';
import { planesPublicos } from '@/lib/datos/suscripcion.ts';
import { PLANTILLAS } from '@/nucleo/plantillas.ts';
import { dolares, PLAN_DE_PRUEBA } from '@/plataforma/planes.ts';
import { Logotipo } from '@/componentes/Logo.tsx';
import { FormRegistro } from './FormRegistro.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Prueba olú gratis' };

export default async function PaginaRegistro({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  const planes = await planesPublicos();
  const elegido = planes.find((p) => p.codigo === plan)?.codigo ?? (planes.some((p) => p.codigo === PLAN_DE_PRUEBA) ? PLAN_DE_PRUEBA : planes[0]?.codigo ?? '');

  return (
    <main className="acceso">
      <div className="caja ancha">
        <div className="logo-acceso">
          <Logotipo alto={52} tono="oscuro" />
        </div>
        <p className="lema">Prueba olú 14 días gratis</p>
        <FormRegistro
          ficha={fichaNueva()}
          plan={elegido}
          planes={planes.map((p) => ({ codigo: p.codigo, nombre: p.nombre, precio: dolares(p.precioUsuario) }))}
          industrias={PLANTILLAS.map((p) => ({ industria: p.industria, nombre: p.nombre }))}
        />
        <p className="pie-acceso">
          ¿Ya tienes cuenta? <Link href="/login">Entra</Link> · <Link href="/precios">Ver planes</Link>
        </p>
      </div>
    </main>
  );
}
