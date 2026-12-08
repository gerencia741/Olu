import Link from 'next/link';
import { notFound } from 'next/navigation';
import { exigirContexto } from '@/lib/contexto.ts';
import { cargarConversacion, listarConversaciones } from '@/lib/datos/conversaciones.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { Bandeja } from '../Bandeja.tsx';
import { Encabezado, filtroDe } from '../Encabezado.tsx';
import { Refresco } from '../Refresco.tsx';
import { Redactar } from '../Redactar.tsx';
import { IconoCanal } from '../IconoCanal.tsx';
import { cerrar, responder } from '../acciones.ts';
import { AlVer } from '../AlVer.tsx';

export const dynamic = 'force-dynamic';

const ESTADO: Record<string, string> = {
  PENDIENTE: 'Enviando…',
  ENVIADO: 'Enviado',
  ENTREGADO: 'Entregado',
  LEIDO: 'Leído',
  FALLIDO: 'No se envió',
};

export default async function PaginaConversacion({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ ver?: string }>;
}) {
  const ctx = await exigirContexto();
  const { id } = await params;
  const filtro = filtroDe((await searchParams).ver);
  const c = await cargarConversacion(ctx, id);
  if (!c) notFound();
  const filas = await listarConversaciones(ctx, filtro);
  const zona = ctx.empresa.zonaHoraria;
  const soloPlantilla = c.ventana !== null && !c.ventana.abierta;

  return (
    <>
      <Encabezado />
      <div className="bandeja">
        <Bandeja filas={filas} filtro={filtro} actual={c.id} zona={zona} />
        <section className="hilo">
          <header className="cabecera-hilo">
            <IconoCanal tipo={c.canal.tipo} />
            <div>
              <Link href={`/contactos/${c.contacto.id}`} className="nombre-hilo">
                {c.contacto.nombre}
              </Link>
              <div className="tenue">
                {c.canal.nombre} · {c.canal.tipo === 'WHATSAPP' ? `+${c.direccion}` : c.direccion}
                {c.ventana?.abierta &&
                  ` · ventana abierta ${c.ventana.minutos >= 60 ? `${Math.floor(c.ventana.minutos / 60)} h` : `${c.ventana.minutos} min`} más`}
              </div>
            </div>
            <form action={cerrar.bind(null, c.id, !c.cerrada)} style={{ marginLeft: 'auto' }}>
              <button type="submit" className="secundario">
                {c.cerrada ? 'Reabrir' : 'Cerrar'}
              </button>
            </form>
          </header>

          <AlVer id={c.id} noLeida={c.noLeida} cuantos={c.mensajes.length} />
          <ol className="mensajes" id="mensajes">
            {c.mensajes.length === 0 && <li className="vacio">Todavía no hay mensajes.</li>}
            {c.mensajes.map((m) => (
              <li key={m.id} className={`mensaje ${m.saliente ? 'saliente' : 'entrante'}${m.estado === 'FALLIDO' ? ' fallido' : ''}`}>
                {m.asunto && <div className="asunto">{m.asunto}</div>}
                <div className="texto">{m.cuerpo}</div>
                <div className="pie-mensaje">
                  {m.saliente && m.autor && <span>{m.autor} · </span>}
                  <time>{mostrarFechaHora(m.creadoEn, zona)}</time>
                  {m.saliente && <span> · {ESTADO[m.estado] ?? m.estado}</span>}
                </div>
                {m.error && <div className="error-mensaje">{m.error}</div>}
              </li>
            ))}
          </ol>

          {c.canal.activo ? (
            <Redactar
              accion={responder.bind(null, c.id)}
              tipo={c.canal.tipo}
              soloPlantilla={soloPlantilla}
              asuntoSugerido={c.asuntoSugerido}
            />
          ) : (
            <p className="vacio">El canal {c.canal.nombre} está desactivado: no se puede responder por aquí.</p>
          )}
        </section>
      </div>
      <Refresco />
    </>
  );
}
