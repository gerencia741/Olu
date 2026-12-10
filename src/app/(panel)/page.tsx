import Link from 'next/link';
import { exigirContexto } from '@/lib/contexto.ts';
import { resumen } from '@/lib/datos/oportunidades.ts';
import { contarMisTareas } from '@/lib/datos/actividades.ts';
import { dinero } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

export default async function Inicio({ searchParams }: { searchParams: Promise<{ bienvenida?: string }> }) {
  const ctx = await exigirContexto();
  const { bienvenida } = await searchParams;
  const [r, tareas] = await Promise.all([resumen(ctx), contarMisTareas(ctx)]);
  const m = ctx.empresa.moneda;
  const alcance =
    ctx.rol.alcance === 'TODO' ? 'de toda la empresa' : ctx.rol.alcance === 'EQUIPO' ? 'tuyos y de tu equipo' : 'tuyos';

  const embudos = [...new Set(r.etapas.map((e) => e.embudo))];

  return (
    <>
      <h1>Hola, {ctx.nombre.split(' ')[0]}</h1>
      {bienvenida && (
        <div className="panel relleno bienvenida">
          <strong>Te damos la bienvenida a olú: tu cuenta ya está lista.</strong>
          <p>Para empezar: invita a tu equipo en <Link href="/configuracion/usuarios">Configuración → Usuarios</Link>, conecta tu WhatsApp o correo en <Link href="/configuracion/canales">Canales</Link> y carga tus primeros <Link href="/contactos">contactos</Link>.</p>
        </div>
      )}
      <p className="subtitulo">Números {alcance}.</p>

      <div className="tarjetas">
        <div className="tarjeta">
          <div className="rotulo">Contactos</div>
          <div className="valor">{r.contactos}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Oportunidades abiertas</div>
          <div className="valor">{r.abiertas.cantidad}</div>
          <div className="nota">{dinero(r.abiertas.valor, m)} en juego</div>
        </div>
        <Link href="/tareas" className={`tarjeta enlace-tarjeta ${tareas.vencidas ? 'con-alerta' : ''}`}>
          <div className="rotulo">Mis tareas</div>
          <div className="valor">{tareas.pendientes}</div>
          <div className="nota">{tareas.vencidas ? `${tareas.vencidas} vencida(s)` : 'Al día'}</div>
        </Link>
        <div className="tarjeta destacada">
          <div className="rotulo">Pronóstico</div>
          <div className="valor">{dinero(r.pronostico, m)}</div>
          <div className="nota">Valor abierto × probabilidad de cada etapa</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Ganado este mes</div>
          <div className="valor">{dinero(r.ganadasMes.valor, m)}</div>
          <div className="nota">{r.ganadasMes.cantidad} cierre(s)</div>
        </div>
      </div>

      {embudos.map((nombre) => {
        const etapas = r.etapas.filter((e) => e.embudo === nombre);
        const max = Math.max(1, ...etapas.map((e) => e.valor));
        return (
          <section key={nombre}>
            <h2>{nombre}</h2>
            <div className="panel">
              <table>
                <thead>
                  <tr>
                    <th>Etapa</th>
                    <th className="num">Oportunidades</th>
                    <th className="num">Valor</th>
                    <th style={{ width: '35%' }} aria-hidden />
                  </tr>
                </thead>
                <tbody>
                  {etapas.map((e) => (
                    <tr key={e.nombre}>
                      <td>
                        {e.nombre} <span className="tenue">· {e.probabilidad}%</span>
                      </td>
                      <td className="num">{e.cantidad}</td>
                      <td className="num">{dinero(e.valor, m)}</td>
                      <td>
                        <div className="barra-valor" style={{ width: `${(e.valor / max) * 100}%` }} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}

      <p style={{ marginTop: 24 }}>
        <Link href="/oportunidades" className="boton">
          Ver el tablero
        </Link>
      </p>
    </>
  );
}
