import { leerBaja } from '@/lib/datos/campanas.ts';
import { confirmarBaja } from './acciones.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Dejar de recibir correos', robots: { index: false }, referrer: 'no-referrer' };

// Abrir el enlace no da de baja: los antivirus de correo abren todos los
// enlaces. Hace falta el botón (o el "cancelar suscripción" del propio
// programa de correo, que llama /api/baja con POST).

export default async function PaginaBaja({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ listo?: string }>;
}) {
  const { token } = await params;
  const { listo } = await searchParams;
  const prueba = token === 'prueba';
  const baja = prueba ? null : await leerBaja(token);

  return (
    <main className="acceso">
      <div className="caja">
        {prueba ? (
          <>
            <h1>Enlace de baja</h1>
            <p className="aviso">Este es el correo de prueba: aquí cada destinatario podrá dejar de recibir tus campañas.</p>
          </>
        ) : !baja ? (
          <>
            <h1>Enlace no válido</h1>
            <p className="error">No reconocemos este enlace. Revisa que esté completo.</p>
          </>
        ) : baja.yaDeBaja || listo ? (
          <>
            <h1>Listo</h1>
            <p className="aviso" role="status">
              {baja.direccion} ya no recibirá campañas por correo de {baja.empresa}. Los mensajes que tú le escribas a la empresa
              se siguen respondiendo.
            </p>
          </>
        ) : (
          <>
            <h1>¿Dejar de recibir correos de {baja.empresa}?</h1>
            <p className="nota">
              Dejarás de recibir sus campañas en {baja.direccion}.
            </p>
            <form action={confirmarBaja.bind(null, token)}>
              <button type="submit" className="ancho">
                Sí, no quiero recibir más
              </button>
            </form>
          </>
        )}
      </div>
    </main>
  );
}
