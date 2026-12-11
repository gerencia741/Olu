import Link from 'next/link';
import { cookies } from 'next/headers';
import { exigirContexto } from '@/lib/contexto.ts';
import { miCalendario } from '@/lib/datos/calendarios-conectados.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { desconectar, guardarOpciones } from './acciones.ts';

export const dynamic = 'force-dynamic';

function leerAviso(v: string | undefined): { ok?: string; error?: string } {
  try {
    const a = v ? (JSON.parse(v) as { ok?: unknown; error?: unknown }) : {};
    return { ok: typeof a.ok === 'string' ? a.ok : undefined, error: typeof a.error === 'string' ? a.error : undefined };
  } catch {
    return {};
  }
}

export default async function MiCalendario() {
  const ctx = await exigirContexto();
  const { conexion: c, disponibles, simulado } = await miCalendario(ctx);
  const aviso = leerAviso((await cookies()).get('aviso-calendario')?.value);
  const ninguno = !disponibles.GOOGLE && !disponibles.MICROSOFT;

  return (
    <>
      <p className="miga">
        <Link href="/agenda">Agenda</Link> / Mi calendario
      </p>
      <h1>Mi calendario</h1>
      <p className="subtitulo">
        Conecta tu Google Calendar u Outlook: lo que tengas ocupado allá no se ofrece en las reservas en línea, y tus citas de olú aparecen
        allá solas.
      </p>

      {aviso.ok && (
        <p className="aviso" role="status">
          {aviso.ok}
        </p>
      )}
      {aviso.error && (
        <p className="error" role="alert">
          {aviso.error}
        </p>
      )}
      {simulado && <p className="nota">Modo simulado (CALENDARIO_SIMULADO=1): no se habla con Google ni con Microsoft.</p>}

      {c ? (
        <section className="panel relleno">
          <h2 style={{ marginTop: 0 }}>
            {c.nombre}{' '}
            <span className={`estado-doc ${c.estado === 'CONECTADO' ? 'ok' : 'ANULADO'}`}>{c.estado === 'CONECTADO' ? 'Conectado' : 'Hay que volver a conectar'}</span>
          </h2>
          <p>
            Cuenta: <strong>{c.cuenta}</strong>
            <span className="tenue">
              {' '}
              · desde {mostrarFechaHora(c.creadoEn, ctx.empresa.zonaHoraria)}
              {c.usadoEn ? ` · usado por última vez ${mostrarFechaHora(c.usadoEn, ctx.empresa.zonaHoraria)}` : ''}
            </span>
          </p>
          {c.ultimoError && <p className="error">Lo último que salió mal: {c.ultimoError}</p>}
          {c.estado !== 'CONECTADO' && (
            <p className="fila-acciones">
              <a className="boton" href={`/api/calendarios/${c.proveedor.toLowerCase()}/conectar`}>
                Volver a conectar {c.nombre}
              </a>
            </p>
          )}

          <Formulario accion={guardarOpciones} boton="Guardar">
            <label className="casilla-texto">
              <input type="checkbox" name="leerOcupados" defaultChecked={c.leerOcupados} /> Lo que tengo ocupado allá no se ofrece en las reservas
              en línea
            </label>
            <label className="casilla-texto">
              <input type="checkbox" name="escribirCitas" defaultChecked={c.escribirCitas} /> Copiar mis citas de olú a ese calendario (y
              cambiarlas o borrarlas cuando cambien aquí)
            </label>
          </Formulario>
          <p className="ayuda">
            olú solo pide ver tu disponibilidad (ocupado o libre, no el contenido de tus eventos) y manejar los eventos que crea.
          </p>
          <Formulario
            accion={desconectar}
            boton="Desconectar"
            className="en-linea peligro"
            confirmar="¿Desconectar tu calendario? Las citas que ya se copiaron se quedan allá, pero dejan de actualizarse."
          />
        </section>
      ) : ninguno ? (
        <p className="vacio panel">
          Este servidor todavía no tiene habilitado Google Calendar ni Outlook. Quien administra olú tiene que configurar GOOGLE_CLIENT_ID y
          MICROSOFT_CLIENT_ID.
        </p>
      ) : (
        <section className="panel relleno">
          <p>Elige tu calendario. Te llevamos a Google o a Microsoft para que des el permiso y vuelves aquí.</p>
          <div className="fila-acciones">
            {disponibles.GOOGLE && (
              <a className="boton" href="/api/calendarios/google/conectar">
                Conectar Google Calendar
              </a>
            )}
            {disponibles.MICROSOFT && (
              <a className={disponibles.GOOGLE ? 'boton secundario' : 'boton'} href="/api/calendarios/microsoft/conectar">
                Conectar Outlook
              </a>
            )}
          </div>
          <p className="ayuda">Outlook sirve para cuentas de Microsoft 365, Outlook.com y Hotmail.</p>
        </section>
      )}
    </>
  );
}
