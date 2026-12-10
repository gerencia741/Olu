import Link from 'next/link';
import { enlaceDeClave } from '@/lib/datos/acceso.ts';
import { Logotipo } from '@/componentes/Logo.tsx';
import { FormClave } from './FormClave.tsx';

export const dynamic = 'force-dynamic';
// El enlace lleva un secreto: que no se filtre a otros sitios ni a buscadores.
export const metadata = { title: 'Contraseña nueva · olú', robots: { index: false }, referrer: 'no-referrer' };

export default async function PaginaClaveNueva({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  // Abrir el enlace no lo gasta (los antivirus del correo lo abren solos): se gasta al guardar.
  const enlace = await enlaceDeClave(token);
  return (
    <main className="acceso">
      <div className="caja">
        <div className="logo-acceso">
          <Logotipo alto={52} tono="oscuro" />
        </div>
        <p className="lema">Crea una contraseña nueva</p>
        {enlace ? (
          <FormClave token={token} email={enlace.email} />
        ) : (
          <>
            <p className="error">El enlace ya no sirve: venció o ya se usó.</p>
            <p className="pie-acceso">
              <Link href="/recuperar">Pedir uno nuevo</Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}
