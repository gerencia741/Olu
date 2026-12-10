import Link from 'next/link';
import { verificarCorreo } from '@/lib/datos/acceso.ts';
import { Logotipo } from '@/componentes/Logo.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Confirmar correo · olú', robots: { index: false }, referrer: 'no-referrer' };

export default async function PaginaVerificar({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Confirmar es inofensivo aunque lo abra un antivirus: no hace falta un botón.
  const ok = await verificarCorreo(token);
  return (
    <main className="acceso">
      <div className="caja">
        <div className="logo-acceso">
          <Logotipo alto={52} tono="oscuro" />
        </div>
        {ok ? (
          <p className="aviso" role="status">
            Listo: tu correo quedó confirmado.
          </p>
        ) : (
          <p className="error">El enlace ya no sirve: venció o ya se usó. Si tu correo sigue sin confirmar, pide otro desde el aviso del panel.</p>
        )}
        <Link href="/" className="boton ancho">
          Ir a olú
        </Link>
      </div>
    </main>
  );
}
