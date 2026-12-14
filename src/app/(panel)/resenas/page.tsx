import Link from 'next/link';
import { exigirContexto, puede } from '@/lib/contexto.ts';
import { FILTROS_RESENA, listarResenas, type FiltroResena } from '@/lib/datos/resenas.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { esBaja } from '@/resenas/reglas.ts';
import { atendida } from './acciones.ts';

export const dynamic = 'force-dynamic';

const porcentaje = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : '—');

export default async function Resenas({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const ctx = await exigirContexto();
  const sp = await searchParams;
  const filtro: FiltroResena = sp.ver && sp.ver in FILTROS_RESENA ? (sp.ver as FiltroResena) : 'todas';
  const { filas, resumen, porAtender, config } = await listarResenas(ctx, filtro);
  const zona = ctx.empresa.zonaHoraria;
  const maximo = Math.max(1, ...resumen.distribucion);

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Reseñas</h1>
          <p className="subtitulo">Pídele a tus clientes que califiquen la atención. Las calificaciones bajas llegan primero al equipo para resolverlas.</p>
        </div>
        {puede(ctx, 'CONFIGURAR') && (
          <Link className="boton secundario" href="/resenas/configuracion">
            Configuración
          </Link>
        )}
      </div>

      {!config.enlaceGoogle && (
        <p className="aviso">
          Falta el enlace de tu perfil de Google: sin él, a los clientes contentos solo se les agradece.{' '}
          {puede(ctx, 'CONFIGURAR') ? <Link href="/resenas/configuracion">Ponerlo</Link> : 'Pídeselo a quien configura la empresa.'}
        </p>
      )}

      <div className="tarjetas">
        <div className="tarjeta destacada">
          <div className="rotulo">Calificación promedio</div>
          <div className="valor">{resumen.promedio === null ? '—' : `${resumen.promedio.toLocaleString('es-EC')} ★`}</div>
          <div className="nota">
            {resumen.respondidas} de {resumen.enviadas} respondieron ({porcentaje(resumen.respondidas, resumen.enviadas)})
          </div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Por atender</div>
          <div className={`valor ${porAtender ? 'alerta-texto' : ''}`}>{porAtender}</div>
          <div className="nota">calificaciones bajas sin resolver</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Fueron a Google</div>
          <div className="valor">{resumen.aGoogle}</div>
          <div className="nota">tocaron «Publicar mi reseña»</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Estrellas</div>
          <div className="barras-estrellas">
            {[5, 4, 3, 2, 1].map((n) => (
              <div key={n} className="fila-estrella">
                <span>{n}★</span>
                <span className="barra-estrella">
                  <span style={{ width: `${(resumen.distribucion[n - 1] / maximo) * 100}%` }} />
                </span>
                <span className="tenue">{resumen.distribucion[n - 1]}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pestanas-listas">
        {(Object.keys(FILTROS_RESENA) as FiltroResena[]).map((f) => (
          <Link key={f} href={f === 'todas' ? '/resenas' : `/resenas?ver=${f}`} className={filtro === f ? 'activa' : ''}>
            {FILTROS_RESENA[f]}
            {f === 'atender' && porAtender ? ` (${porAtender})` : ''}
          </Link>
        ))}
      </div>

      {filas.length === 0 ? (
        <p className="vacio panel">
          {filtro === 'todas' ? 'Todavía no se ha pedido ninguna reseña. Pídela desde la ficha de un contacto o con la automatización «Pedir reseña después de la cita».' : 'No hay ninguna aquí.'}
        </p>
      ) : (
        <table className="tabla panel">
          <thead>
            <tr>
              <th>Cliente</th>
              <th>Pedida</th>
              <th>Calificación</th>
              <th>Comentario</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((s) => {
              const baja = s.estrellas !== null && esBaja(s.estrellas, config.umbral);
              return (
                <tr key={s.id}>
                  <td>
                    <Link href={`/contactos/${s.contacto.id}`}>{`${s.contacto.nombres} ${s.contacto.apellidos}`.trim()}</Link>
                  </td>
                  <td className="tenue">
                    {mostrarFechaHora(s.creadoEn, zona, false)}
                    <div>
                      {s.origen === 'AUTOMATIZACION' ? 'automatización' : (s.pedidaPor?.usuario.nombre ?? 'equipo')}
                      {s.canal ? ` · ${s.canal}` : ' · enlace'}
                    </div>
                  </td>
                  <td>
                    {s.estrellas === null ? (
                      <span className="tenue">{s.vistaEn ? 'Lo abrió, sin calificar' : 'Sin respuesta'}</span>
                    ) : (
                      <span className={`estrellas-tabla ${baja ? 'baja' : ''}`} aria-label={`${s.estrellas} de 5`}>
                        {'★'.repeat(s.estrellas)}
                        <span className="tenue">{'★'.repeat(5 - s.estrellas)}</span>
                      </span>
                    )}
                  </td>
                  <td className="comentario-resena">{s.comentario || <span className="tenue">—</span>}</td>
                  <td>
                    {baja && !s.atendidaEn && (
                      <form action={atendida.bind(null, s.id)}>
                        <button type="submit" className="secundario">
                          Marcar atendida
                        </button>
                      </form>
                    )}
                    {s.atendidaEn && <span className="estado-doc FIRMADO">Atendida{s.atendidaPor ? ` por ${s.atendidaPor.usuario.nombre}` : ''}</span>}
                    {s.googleEn && <span className="estado-doc ENVIADO">Fue a Google</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}
