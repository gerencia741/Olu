import Link from 'next/link';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import type { Filtro } from '@/lib/datos/conversaciones.ts';
import { revisarCorreo } from './acciones.ts';

export function filtroDe(v: string | undefined): Filtro {
  return v === 'no-leidas' || v === 'cerradas' ? v : 'abiertas';
}

export async function Encabezado() {
  const ctx = await exigirContexto();
  return (
    <div className="encabezado-pagina">
      <div>
        <h1>Conversaciones</h1>
        <p className="subtitulo">WhatsApp, Messenger, Instagram y correo en una sola bandeja.</p>
      </div>
      <div className="fila-acciones">
        <form action={revisarCorreo}>
          <button type="submit" className="secundario">Revisar correo</button>
        </form>
        {puede(ctx, 'CONFIGURAR') && (
          <Link href="/configuracion/canales" className="boton secundario">
            Canales
          </Link>
        )}
      </div>
    </div>
  );
}
