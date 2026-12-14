import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { listarContratos } from '@/lib/datos/contratos.ts';
import { fechaEn } from '@/lib/formato.ts';
import { ESTADOS_CONTRATO, nombreEstadoContrato } from '@/contratos/reglas.ts';

export const dynamic = 'force-dynamic';

export default async function Contratos({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const ctx = await exigirPermiso('CONTRATOS');
  const sp = await searchParams;
  const estado = sp.estado && sp.estado in ESTADOS_CONTRATO ? sp.estado : undefined;
  const { filas, resumen } = await listarContratos(ctx, { estado });
  const zona = ctx.empresa.zonaHoraria;
  const n = (e: string) => resumen[e] ?? 0;

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Contratos</h1>
          <p className="subtitulo">Mándale al cliente un enlace para leer y firmar el contrato desde el celular o la computadora.</p>
        </div>
        <div className="fila-acciones">
          <Link className="boton secundario" href="/contratos/plantillas">
            Plantillas
          </Link>
          <Link className="boton" href="/contratos/nuevo">
            Nuevo contrato
          </Link>
        </div>
      </div>

      <div className="tarjetas">
        <div className="tarjeta destacada">
          <div className="rotulo">Por firmar</div>
          <div className="valor">{n('ENVIADO')}</div>
          <div className="nota">esperando al cliente</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Firmados</div>
          <div className="valor">{n('FIRMADO')}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Borradores</div>
          <div className="valor">{n('BORRADOR')}</div>
        </div>
      </div>

      <div className="pestanas-listas">
        <Link href="/contratos" className={!estado ? 'activa' : ''}>
          Todos
        </Link>
        {Object.keys(ESTADOS_CONTRATO).map((e) => (
          <Link key={e} href={`/contratos?estado=${e}`} className={estado === e ? 'activa' : ''}>
            {nombreEstadoContrato(e)} ({n(e)})
          </Link>
        ))}
      </div>

      {filas.length === 0 ? (
        <p className="vacio panel">
          {estado ? 'No hay ninguno en este estado.' : 'Todavía no hay contratos.'} Empieza por una <Link href="/contratos/plantillas">plantilla</Link>, o crea uno
          desde la ficha de un contacto o una cotización.
        </p>
      ) : (
        <table className="tabla panel">
          <thead>
            <tr>
              <th>Número</th>
              <th>Cliente</th>
              <th>Título</th>
              <th>Estado</th>
              <th>Seguimiento</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((c) => (
              <tr key={c.id}>
                <td>
                  <Link href={`/contratos/${c.id}`}>{c.numeroVisible}</Link>
                </td>
                <td>
                  <Link href={`/contactos/${c.contacto.id}`}>{`${c.contacto.nombres} ${c.contacto.apellidos}`.trim()}</Link>
                </td>
                <td>{c.titulo}</td>
                <td>
                  <span className={`estado-doc ${c.estado}`}>{nombreEstadoContrato(c.estado)}</span>
                </td>
                <td className="tenue">
                  {c.firmadoEn
                    ? `Firmado el ${fechaEn(c.firmadoEn, zona)}`
                    : c.estado === 'ENVIADO'
                      ? `${c.vistoEn ? `Lo abrió el ${fechaEn(c.vistoEn, zona)}` : 'Aún no lo abre'}${c.venceEn ? ` · hasta el ${fechaEn(c.venceEn, zona)}` : ''}`
                      : c.rechazadoEn
                        ? `No lo firmó (${fechaEn(c.rechazadoEn, zona)})`
                        : c.anuladoEn
                          ? `Anulado el ${fechaEn(c.anuladoEn, zona)}`
                          : `Creado el ${fechaEn(c.creadoEn, zona)}`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
