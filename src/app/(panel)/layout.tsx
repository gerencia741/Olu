import Link from 'next/link';
import { cargarContexto, puede, tieneModulo } from '@/lib/contexto.ts';
import { empresasDelUsuario } from '@/lib/datos/configuracion.ts';
import { contarMisTareas } from '@/lib/datos/actividades.ts';
import { contarNoLeidas } from '@/lib/datos/conversaciones.ts';
import { contarCitasHoy } from '@/lib/datos/agenda.ts';
import { plantillaDe } from '@/nucleo/plantillas.ts';
import { cambiarEmpresa, salir } from '../login/acciones.ts';
import { Nav, type Enlace } from './nav.tsx';
import { Logotipo } from '@/componentes/Logo.tsx';
import { Formulario } from '@/componentes/Formulario.tsx';
import { reenviarConfirmacion } from './acciones-cuenta.ts';

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  // Sin bloquear aquí: la página de suscripción tiene que abrir aunque la
  // cuenta no esté al día. Cada página exige estarlo con exigirContexto.
  const ctx = await cargarContexto();
  const { bloqueada, aviso } = ctx.suscripcion;
  const facturacion = puede(ctx, 'FACTURACION');
  const [empresas, tareas, noLeidas, citasHoy] = await Promise.all([
    empresasDelUsuario(ctx),
    bloqueada ? { pendientes: 0, vencidas: 0 } : contarMisTareas(ctx),
    bloqueada ? 0 : contarNoLeidas(ctx),
    bloqueada ? 0 : contarCitasHoy(ctx),
  ]);

  let enlaces: Enlace[] = [
    { href: '/', texto: 'Inicio' },
    { href: '/conversaciones', texto: 'Conversaciones', cuenta: noLeidas, alerta: noLeidas > 0, descripcion: `${noLeidas} sin leer` },
    { href: '/contactos', texto: 'Contactos' },
    { href: '/oportunidades', texto: 'Oportunidades' },
    { href: '/agenda', texto: 'Agenda', cuenta: citasHoy, descripcion: `${citasHoy} cita${citasHoy === 1 ? '' : 's'} hoy` },
    { href: '/tareas', texto: 'Tareas', cuenta: tareas.pendientes, alerta: tareas.vencidas > 0 },
    { href: '/productos', texto: 'Productos' },
    ...(puede(ctx, 'COBROS') ? [{ href: '/cobros', texto: 'Cotizaciones y cobros' }] : []),
    ...(puede(ctx, 'CONTRATOS') ? [{ href: '/contratos', texto: 'Contratos' }] : []),
    { href: '/resenas', texto: 'Reseñas' },
    { href: '/reportes', texto: 'Reportes' },
  ];
  if (tieneModulo(ctx, 'SEGUROS')) {
    enlaces.push({ href: '/polizas', texto: 'Pólizas' });
    if (puede(ctx, 'COMISIONES')) enlaces.push({ href: '/cartera', texto: 'Comisiones y cartera' });
  }
  if (puede(ctx, 'CONFIGURAR')) {
    enlaces.push({ href: '/captura', texto: 'Captura' }, { href: '/automatizaciones', texto: 'Automatizaciones' });
  }
  if (puede(ctx, 'CAMPANAS')) enlaces.push({ href: '/campanas', texto: 'Campañas' });
  if (puede(ctx, 'CONFIGURAR') || puede(ctx, 'USUARIOS')) {
    enlaces.push({ href: '/configuracion', texto: 'Configuración' });
  }
  if (facturacion) enlaces.push({ href: '/suscripcion', texto: 'Plan y pago' });
  if (bloqueada) enlaces = enlaces.filter((e) => e.href === '/suscripcion');

  return (
    <div className="marco">
      <aside className="barra">
        <div className="logo-barra">
          <Logotipo alto={30} />
        </div>
        <div className="marca">
          {ctx.empresa.nombre}
          <small>{plantillaDe(ctx.empresa.industria).nombre}</small>
        </div>

        {empresas.length > 1 && (
          <form action={cambiarEmpresa} className="selector-empresa">
            <select name="empresaId" defaultValue={ctx.empresaId} aria-label="Cambiar de empresa">
              {empresas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nombre}
                </option>
              ))}
            </select>
            <button type="submit" className="secundario">Ir</button>
          </form>
        )}

        <Nav enlaces={enlaces} />

        <div className="pie-barra">
          <div>{ctx.nombre}</div>
          <div className="rol">{ctx.rol.nombre}</div>
          <form action={salir} style={{ marginTop: 10 }}>
            <button type="submit" className="secundario" style={{ padding: '6px 12px' }}>
              Salir
            </button>
          </form>
        </div>
      </aside>

      <main className="contenido">
        {aviso && !bloqueada && (
          <p className={`aviso-cuenta ${ctx.suscripcion.estado === 'PAGO_PENDIENTE' ? 'urgente' : ''}`}>
            {aviso}
            {facturacion && <Link href="/suscripcion">{ctx.suscripcion.estado === 'PRUEBA' ? 'Elegir plan' : 'Ver plan y pago'}</Link>}
          </p>
        )}
        {!ctx.correoVerificado && (
          <div className="aviso-cuenta">
            Confirma que tu correo es tuyo: abre el enlace que te enviamos o pide uno nuevo.
            <Formulario accion={reenviarConfirmacion} boton="Reenviar enlace" className="formulario en-linea" />
          </div>
        )}
        {children}
      </main>
    </div>
  );
}
