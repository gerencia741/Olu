import { notFound, redirect } from 'next/navigation';
import Link from 'next/link';
import { exigirPermiso, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { cargarCampana, datosEditor } from '@/lib/datos/campanas.ts';
import { nombreEstado, porcentaje, TOPE_EN_PRUEBA } from '@/campanas/reglas.ts';
import { mostrarFechaHora, utcALocal } from '@/nucleo/fechas.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
import { Editor } from '../Editor.tsx';
import { leerDiseno, renderizarHtml } from '@/correo/diseno.ts';
import { pieDeCampana } from '@/lib/datos/plantillas-correo.ts';
import { cancelar, duplicar, eliminar, enviar, guardar, prueba } from '../acciones.ts';

export const dynamic = 'force-dynamic';

const ESTADO_DESTINATARIO: Record<string, string> = {
  PENDIENTE: 'Por enviar',
  ENVIADO: 'Enviado',
  ENTREGADO: 'Entregado',
  LEIDO: 'Leído',
  FALLIDO: 'Falló',
  OMITIDO: 'No se envió',
};

export default async function PaginaCampana({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await exigirPermiso('CAMPANAS');
  if (!tieneAutomatizaciones(ctx)) redirect('/campanas');
  const { id } = await params;
  const c = await cargarCampana(ctx, id);
  if (!c) notFound();
  const zona = ctx.empresa.zonaHoraria;
  const m = c.metricas;
  const enCurso = c.estado === 'PROGRAMADA' || c.estado === 'ENVIANDO';

  return (
    <>
      <p className="miga">
        <Link href="/campanas">← Campañas</Link>
      </p>
      <div className="encabezado-pagina">
        <div>
          <h1>{c.nombre}</h1>
          <p className="subtitulo">
            <span className={`estado-campana ${c.estado}`}>{nombreEstado(c.estado)}</span> · {c.canal.nombre} · {c.descripcionSegmento}
            {c.autor && ` · creada por ${c.autor}`}
          </p>
        </div>
        <div className="fila-acciones">
          {c.estado !== 'BORRADOR' && (
            <form action={duplicar.bind(null, c.id)}>
              <button type="submit" className="secundario">Duplicar</button>
            </form>
          )}
          {enCurso && (
            <form action={cancelar.bind(null, c.id)}>
              <button type="submit" className="secundario peligro-texto">Detener envío</button>
            </form>
          )}
        </div>
      </div>

      {c.estado === 'BORRADOR' ? (
        <>
          <div className="panel relleno">
            <h2>¿A quiénes llega?</h2>
            {c.audiencia && (
              <>
                <p className="audiencia">
                  <span>
                    <strong>{c.audiencia.incluidos}</strong> contacto{c.audiencia.incluidos === 1 ? '' : 's'}
                  </span>
                  {c.audiencia.sinDireccion > 0 && (
                    <span className="tenue">
                      {c.audiencia.sinDireccion} sin {c.tipo === 'CORREO' ? 'correo' : 'teléfono'}
                    </span>
                  )}
                  {c.audiencia.deBaja > 0 && <span className="tenue">{c.audiencia.deBaja} pidieron no recibir campañas</span>}
                  {c.audiencia.repetidos > 0 && <span className="tenue">{c.audiencia.repetidos} con la dirección repetida</span>}
                </p>
                {ctx.suscripcion.estado === 'PRUEBA' && c.audiencia.incluidos > TOPE_EN_PRUEBA && (
                  <p className="error">Durante la prueba gratis una campaña llega hasta {TOPE_EN_PRUEBA} contactos.</p>
                )}
              </>
            )}
            <Formulario accion={enviar.bind(null, c.id)} boton="Confirmar envío" className="formulario envio-campana">
              <div className="modos">
                <label className="casilla-texto">
                  <input type="radio" name="modo" value="ahora" defaultChecked /> Enviar ahora
                </label>
                <label className="casilla-texto">
                  <input type="radio" name="modo" value="programar" /> Programar para
                </label>
                <input
                  name="fecha"
                  type="datetime-local"
                  aria-label="Fecha y hora del envío"
                  defaultValue={utcALocal(new Date(Date.now() + 3_600_000), zona)}
                  style={{ width: 'auto' }}
                />
              </div>
              <p className="nota">Guarda los cambios antes de confirmar: se envía lo último guardado.</p>
            </Formulario>
            {c.tipo === 'CORREO' && (
              <Formulario accion={prueba.bind(null, c.id)} boton="Enviarme una prueba" className="formulario en-linea" />
            )}
          </div>

          <h2>Contenido</h2>
          <div className="panel relleno">
            <Editor
              inicial={{
                nombre: c.nombre,
                canalId: c.canalId,
                asunto: c.asunto ?? '',
                texto: c.texto,
                plantilla: c.plantilla ?? '',
                idioma: c.idioma,
                parametros: c.parametros,
                plantillaCorreoId: c.plantillaCorreoId ?? '',
                segmento: c.segmento,
              }}
              opciones={await datosEditor(ctx)}
              accion={guardar.bind(null, c.id)}
            />
            <form action={eliminar.bind(null, c.id)} style={{ marginTop: 12 }}>
              <button type="submit" className="secundario">Eliminar borrador</button>
            </form>
          </div>
        </>
      ) : (
        <>
          <div className="tarjetas compactas">
            <div className="tarjeta">
              <div className="rotulo">Enviados</div>
              <div className="valor">{m.enviados}</div>
              <div className="nota">de {m.total}{m.pendientes ? ` · faltan ${m.pendientes}` : ''}</div>
            </div>
            {c.tipo === 'WHATSAPP' && (
              <>
                <div className="tarjeta">
                  <div className="rotulo">Entregados</div>
                  <div className="valor">{m.entregados}</div>
                  <div className="nota">{porcentaje(m.entregados, m.enviados)}</div>
                </div>
                <div className="tarjeta">
                  <div className="rotulo">Leídos</div>
                  <div className="valor">{m.leidos}</div>
                  <div className="nota">{porcentaje(m.leidos, m.enviados)}</div>
                </div>
              </>
            )}
            <div className="tarjeta">
              <div className="rotulo">Respuestas</div>
              <div className="valor">{m.respuestas}</div>
              <div className="nota">{porcentaje(m.respuestas, m.enviados)}</div>
            </div>
            <div className={`tarjeta ${m.fallidos ? 'con-alerta' : ''}`}>
              <div className="rotulo">Fallidos</div>
              <div className="valor">{m.fallidos}</div>
              {m.omitidos > 0 && <div className="nota">{m.omitidos} no se enviaron</div>}
            </div>
            <div className="tarjeta">
              <div className="rotulo">Bajas</div>
              <div className="valor">{m.bajas}</div>
              <div className="nota">{porcentaje(m.bajas, m.enviados)}</div>
            </div>
          </div>
          <p className="nota">
            {[
              c.estado === 'PROGRAMADA' && c.programadaPara && `Sale el ${mostrarFechaHora(c.programadaPara, zona)}`,
              c.iniciadaEn && `Empezó el ${mostrarFechaHora(c.iniciadaEn, zona)}`,
              c.terminadaEn && `${c.estado === 'CANCELADA' ? 'Se detuvo' : 'Terminó'} el ${mostrarFechaHora(c.terminadaEn, zona)}`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {c.estado === 'ENVIANDO' && <p className="nota">Se envía por partes para no saturar el canal: recarga para ver el avance.</p>}
          {c.tipo === 'CORREO' && (
            <p className="nota">El correo no avisa si se entregó o se leyó; las respuestas y las bajas sí se cuentan.</p>
          )}

          <h2>Mensaje</h2>
          {c.tipo === 'WHATSAPP' ? (
            <p className="vista-mensaje">
              Plantilla «{c.plantilla}» ({c.idioma}){c.parametros.length > 0 && ` con ${c.parametros.join(', ')}`}
            </p>
          ) : c.diseno ? (
            <>
              {c.asunto && <p className="vista-mensaje">Asunto: {c.asunto}</p>}
              <iframe
                title="El correo que se envió"
                sandbox=""
                className="vista-correo"
                srcDoc={renderizarHtml(leerDiseno(c.diseno), {
                  asunto: c.asunto ?? '',
                  vars: { empresa: ctx.empresa.nombre },
                  pie: pieDeCampana(ctx.empresa.nombre, '#'),
                })}
              />
            </>
          ) : (
            <pre className="vista-mensaje">
              {c.asunto && `Asunto: ${c.asunto}\n\n`}
              {c.texto}
            </pre>
          )}

          <h2>Destinatarios</h2>
          <div className="panel">
            <table>
              <thead>
                <tr>
                  <th>Contacto</th>
                  <th>Dirección</th>
                  <th>Estado</th>
                  <th>Respondió</th>
                </tr>
              </thead>
              <tbody>
                {c.destinatarios.map((d) => {
                  const estado = d.estado === 'ENVIADO' && d.mensaje ? d.mensaje.estado : d.estado;
                  const motivo = d.motivo ?? d.mensaje?.error;
                  return (
                    <tr key={d.id}>
                      <td>
                        <Link href={`/contactos/${d.contacto.id}`}>
                          {d.contacto.nombres} {d.contacto.apellidos}
                        </Link>
                      </td>
                      <td className="tenue">{d.direccion}</td>
                      <td>
                        {ESTADO_DESTINATARIO[estado] ?? estado}
                        {motivo && (estado === 'FALLIDO' || estado === 'OMITIDO') && <div className="tenue">{motivo}</div>}
                        {d.bajaEn && <div className="tenue">Se dio de baja</div>}
                      </td>
                      <td>
                        {d.respondioEn ? (
                          d.conversacionId ? <Link href={`/conversaciones/${d.conversacionId}`}>Sí, ver</Link> : 'Sí'
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {m.total > c.destinatarios.length && <p className="nota relleno">Se muestran los primeros {c.destinatarios.length}.</p>}
          </div>
        </>
      )}
    </>
  );
}
