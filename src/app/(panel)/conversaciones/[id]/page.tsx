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
import { esRedSocial, TIPOS_CANAL } from '@/canales/comun.ts';
import { cerrar, iaEnConversacion, responder, resumir, sugerir } from '../acciones.ts';
import { asistenteDeEmpresa } from '@/lib/datos/ia.ts';
import { Formulario } from '@/componentes/Formulario.tsx';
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
  const social = esRedSocial(c.canal.tipo);
  const soloPlantilla = !social && c.ventana !== null && !c.ventana.abierta;
  const sinVentana = social && !c.ventana?.abierta;
  const ia = await asistenteDeEmpresa(ctx);
  const iaResponde = ia?.modo === 'AUTOMATICO' && (!ia.canales.length || ia.canales.includes(c.canalId));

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
                {c.canal.nombre} · {c.canal.tipo === 'WHATSAPP' ? `+${c.direccion}` : social ? TIPOS_CANAL[c.canal.tipo] : c.direccion}
                {c.ventana?.abierta &&
                  ` · ${c.ventana.agente ? 'solo respuestas del equipo' : 'ventana abierta'} ${c.ventana.minutos >= 2880 ? `${Math.floor(c.ventana.minutos / 1440)} días` : c.ventana.minutos >= 60 ? `${Math.floor(c.ventana.minutos / 60)} h` : `${c.ventana.minutos} min`} más`}
              </div>
            </div>
            <form action={cerrar.bind(null, c.id, !c.cerrada)} style={{ marginLeft: 'auto' }}>
              <button type="submit" className="secundario">
                {c.cerrada ? 'Reabrir' : 'Cerrar'}
              </button>
            </form>
          </header>

          {ia && (
            <div className={`barra-ia${iaResponde && !c.ia.pausada ? ' activa' : ''}`}>
              <span>
                {!iaResponde
                  ? 'Asistente de IA: sugiere respuestas.'
                  : c.ia.pausada
                    ? `IA en pausa${c.ia.motivo ? `: ${c.ia.motivo.replace(/[.s]+$/, '')}` : ''}.`
                    : `La IA responde sola en esta conversación${c.ia.respuestas ? ` (${c.ia.respuestas} ${c.ia.respuestas === 1 ? 'respuesta seguida' : 'respuestas seguidas'})` : ''}. Si escribes tú, se pausa.`}
              </span>
              {iaResponde && (
                <form action={iaEnConversacion.bind(null, c.id, c.ia.pausada)}>
                  <button type="submit" className="secundario">
                    {c.ia.pausada ? 'Que responda la IA' : 'Pausar IA'}
                  </button>
                </form>
              )}
              <Formulario accion={resumir.bind(null, c.id)} boton="Resumir en la ficha" className="en-linea" />
            </div>
          )}
          <AlVer id={c.id} noLeida={c.noLeida} cuantos={c.mensajes.length} />
          <ol className="mensajes" id="mensajes">
            {c.mensajes.length === 0 && <li className="vacio">Todavía no hay mensajes.</li>}
            {c.mensajes.map((m) => (
              <li key={m.id} className={`mensaje ${m.saliente ? 'saliente' : 'entrante'}${m.porIA ? ' por-ia' : ''}${m.estado === 'FALLIDO' ? ' fallido' : ''}`}>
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

          {c.canal.activo && sinVentana ? (
            <p className="vacio">
              Pasaron más de 24 h desde el último mensaje del cliente: {TIPOS_CANAL[c.canal.tipo]} ya no deja responder. Cuando vuelva a
              escribir, podrás contestarle aquí.
            </p>
          ) : c.canal.activo ? (
            <Redactar
              accion={responder.bind(null, c.id)}
              tipo={c.canal.tipo}
              soloPlantilla={soloPlantilla}
              asuntoSugerido={c.asuntoSugerido}
              sugerir={ia ? sugerir.bind(null, c.id) : undefined}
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
