import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirPermiso } from '@/lib/contexto.ts';
import { cargarContrato } from '@/lib/datos/contratos.ts';
import { fechaEn } from '@/lib/formato.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { nombreEstadoContrato } from '@/contratos/reglas.ts';
import { numeroVisible } from '@/cobros/reglas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { EliminarConAviso } from '@/componentes/EliminarConAviso.tsx';
import { HojaContrato } from '@/componentes/HojaContrato.tsx';
import { BotonImprimir } from '@/componentes/BotonImprimir.tsx';
import { anular, duplicar, eliminar, emitir, enviar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function VerContrato({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('CONTRATOS');
  const { id } = await params;
  const c = await cargarContrato(ctx, id);
  if (!c) notFound();
  const zona = ctx.empresa.zonaHoraria;
  const cliente = `${c.contacto.nombres} ${c.contacto.apellidos}`.trim();
  const borrador = c.estado === 'BORRADOR';
  const porFirmar = c.estado === 'ENVIADO';
  const vencido = porFirmar && !!c.venceEn && c.venceEn.getTime() <= Date.now();
  const mensaje = `Hola ${c.contacto.nombres}, te comparto el contrato «${c.titulo}». Puedes leerlo y firmarlo aquí: ${c.enlace}`;
  const firma = c.firmadoEn ? { nombre: c.firmaNombre ?? '', imagen: c.firmaImagen, fecha: c.firmadoEn, ip: c.firmaIp } : null;

  return (
    <>
      <p className="miga no-imprimir">
        <Link href="/contratos">Contratos</Link> / {c.numeroVisible}
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>
            {c.titulo} <span className={`estado-doc ${c.estado}`}>{nombreEstadoContrato(c.estado)}</span>
          </h1>
          <p className="subtitulo">
            {c.numeroVisible} · para <Link href={`/contactos/${c.contacto.id}`}>{cliente}</Link>
            {c.autor && ` · hecho por ${c.autor}`}
            {c.plantilla && ` · plantilla «${c.plantilla.nombre}»`}
            {c.cotizacion && (
              <>
                {' · '}
                <Link href={`/cobros/${c.cotizacion.id}`}>{numeroVisible('COTIZACION', c.cotizacion.numero)}</Link>
              </>
            )}
            {c.oportunidad && (
              <>
                {' · '}
                <Link href={`/oportunidades/${c.oportunidad.id}`}>{c.oportunidad.titulo}</Link>
              </>
            )}
          </p>
        </div>
        <div className="fila-acciones no-imprimir">
          {borrador && (
            <Link className="boton secundario" href={`/contratos/${c.id}/editar`}>
              Editar
            </Link>
          )}
          <form action={duplicar.bind(null, c.id)}>
            <button type="submit" className="secundario">
              Duplicar
            </button>
          </form>
          <BotonImprimir />
        </div>
      </div>

      <div className="dos-columnas">
        <HojaContrato
          d={{ numero: c.numeroVisible, titulo: c.titulo, cuerpo: c.cuerpo, empresa: ctx.empresa.nombre, cliente, zona, enviadoEn: c.enviadoEn, venceEn: c.venceEn, huella: c.huella, firma }}
        />

        <div className="no-imprimir" style={{ display: 'grid', gap: 16, alignContent: 'start' }}>
          {borrador && (
            <section className="panel relleno">
              <h2>Es un borrador</h2>
              {c.faltan.length > 0 ? (
                <p className="error">
                  Faltan datos: {c.faltan.join(', ')}. <Link href={`/contratos/${c.id}/editar`}>Edítalo</Link> y escríbelos.
                </p>
              ) : (
                <p className="nota">El cliente no lo puede ver todavía. Cuando lo dejes listo, el texto ya no se puede cambiar.</p>
              )}
              <Formulario accion={emitir.bind(null, c.id)} boton="Dejar listo para firmar" confirmar="Después de esto el texto ya no se puede cambiar. ¿Seguir?" />
              <EliminarConAviso accion={eliminar.bind(null, c.id)} pregunta="¿Borrar este borrador?" texto="Borrar borrador" />
            </section>
          )}

          {porFirmar && !vencido && (
            <section className="panel relleno">
              <h2>Mandar para firmar</h2>
              <p className="nota">
                Enlace: <a href={c.enlace} target="_blank" rel="noreferrer">{c.enlace}</a>
              </p>
              {c.canales.length ? (
                <Formulario accion={enviar.bind(null, c.id)} boton="Enviar">
                  <div className="campo">
                    <label htmlFor="e-canal">Por</label>
                    <select id="e-canal" name="canalId">
                      {c.canales.map((x) => (
                        <option key={x.id} value={x.id}>
                          {x.nombre}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="campo">
                    <label htmlFor="e-texto">Mensaje</label>
                    <textarea id="e-texto" name="texto" rows={4} defaultValue={mensaje} />
                  </div>
                </Formulario>
              ) : (
                <p className="tenue">
                  Copia el enlace y mándalo por donde quieras, o <Link href="/configuracion/canales">conecta un canal</Link> para enviarlo desde aquí.
                </p>
              )}
            </section>
          )}

          <section className="panel relleno">
            <h2>Seguimiento</h2>
            <ul className="lista-simple">
              <li>Creado el {fechaEn(c.creadoEn, zona)}</li>
              {c.enviadoEn && <li>Listo para firmar desde el {mostrarFechaHora(c.enviadoEn, zona)}</li>}
              {porFirmar && <li>{c.vistoEn ? `El cliente lo abrió el ${mostrarFechaHora(c.vistoEn, zona)} (${c.vistas} ${c.vistas === 1 ? 'vez' : 'veces'})` : 'El cliente aún no lo abre.'}</li>}
              {c.venceEn && !c.firmadoEn && <li className={vencido ? 'error' : undefined}>{vencido ? 'Venció el plazo para firmar' : 'Puede firmar hasta el'} {fechaEn(c.venceEn, zona)}</li>}
              {c.firmadoEn && (
                <li>
                  <strong>Firmado</strong> por {c.firmaNombre} el {mostrarFechaHora(c.firmadoEn, zona)}
                  {c.firmaIp && <span className="tenue"> · IP {c.firmaIp}</span>}
                  {c.firmaAgente && <div className="tenue agente-firma">{c.firmaAgente}</div>}
                </li>
              )}
              {c.rechazadoEn && (
                <li>
                  <strong>No lo firmó</strong> ({mostrarFechaHora(c.rechazadoEn, zona)}){c.motivoRechazo && <>: «{c.motivoRechazo}»</>}
                </li>
              )}
              {c.anuladoEn && <li>Anulado el {mostrarFechaHora(c.anuladoEn, zona)}</li>}
            </ul>
            {(c.estado === 'RECHAZADO' || c.estado === 'ANULADO' || vencido) && <p className="nota">Para mandar otro, usa «Duplicar»: sale un borrador con el mismo texto.</p>}
            {porFirmar && <EliminarConAviso accion={anular.bind(null, c.id)} pregunta="¿Anular este contrato? El cliente ya no podrá firmarlo." texto="Anular" />}
            {c.firmadoEn && (
              <p className="tenue">
                Copia del cliente: <a href={c.enlace} target="_blank" rel="noreferrer">enlace del contrato firmado</a>
              </p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
