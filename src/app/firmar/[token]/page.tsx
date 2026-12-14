import { leerSesion } from '@/lib/sesion.ts';
import { leerContratoPublico } from '@/lib/datos/contratos-publico.ts';
import { HojaContrato } from '@/componentes/HojaContrato.tsx';
import { BotonImprimir } from '@/componentes/BotonImprimir.tsx';
import { nombreEstadoContrato } from '@/contratos/reglas.ts';
import { fechaEn } from '@/lib/formato.ts';
import { firmar, rechazar } from './acciones.ts';
import { Firmar } from './Firmar.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Contrato para firmar', robots: { index: false }, referrer: 'no-referrer' };

export default async function FirmarContrato({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ firmado?: string; rechazado?: string }>;
}) {
  const { token } = await params;
  const { firmado, rechazado } = await searchParams;
  // Si lo abre alguien del equipo (con sesión), no cuenta como visto por el cliente.
  const c = await leerContratoPublico(token, !(await leerSesion()));
  if (!c) {
    return (
      <main className="acceso">
        <div className="caja">
          <h1>Enlace no válido</h1>
          <p className="error">No encontramos este contrato. Revisa que el enlace esté completo o pide uno nuevo.</p>
        </div>
      </main>
    );
  }
  const estado = c.vencido ? 'Venció el plazo' : nombreEstadoContrato(c.estado);

  return (
    <main className="publico-doc">
      <div className="publico-doc-barra fila-acciones no-imprimir">
        <span className={`estado-doc ${c.vencido ? 'ANULADO' : c.estado}`}>{estado}</span>
        <span style={{ marginLeft: 'auto' }}>
          <BotonImprimir texto={c.firma ? 'Descargar copia (PDF)' : 'Imprimir o guardar PDF'} />
        </span>
      </div>

      {firmado && c.firma && (
        <p className="aviso no-imprimir" role="status">
          ¡Listo! Firmaste el contrato. Guarda este enlace o descarga tu copia en PDF.
        </p>
      )}
      {rechazado && (
        <p className="aviso no-imprimir" role="status">
          Listo, {c.empresa} sabe que no lo firmaste.
        </p>
      )}
      {c.estado === 'ANULADO' && (
        <p className="error no-imprimir" role="alert">
          {c.empresa} anuló este contrato: ya no se puede firmar.
        </p>
      )}
      {c.vencido && (
        <p className="error no-imprimir" role="alert">
          El plazo para firmar terminó el {fechaEn(c.venceEn!, c.zona)}. Escríbele a {c.empresa} para que te mande uno nuevo.
        </p>
      )}

      <HojaContrato d={c} />

      {c.puedeFirmar && (
        <section className="panel relleno no-imprimir">
          <h2>Firmar</h2>
          <p className="nota">
            Al firmar quedan registrados tu nombre, la fecha y hora, tu dirección IP y el navegador que usas, junto con la huella del texto. Recibes la
            misma copia que {c.empresa}.
          </p>
          <Firmar firmar={firmar.bind(null, token)} rechazar={rechazar.bind(null, token)} nombreSugerido={c.cliente} />
        </section>
      )}
      <p className="pie-acceso no-imprimir">Enviado con olú</p>
    </main>
  );
}
