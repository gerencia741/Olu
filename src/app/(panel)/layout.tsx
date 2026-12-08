import { exigirSesion } from '@/lib/permisos.ts';
import { salir } from '../login/acciones.ts';
import { Nav, type Enlace } from './nav.tsx';

const ETIQUETA_ROL: Record<string, string> = {
  ADMIN: 'Administrador',
  COACH: 'Coach',
  ASESOR: 'Asesor',
};

export default async function LayoutPanel({ children }: { children: React.ReactNode }) {
  const sesion = await exigirSesion();

  const enlaces: Enlace[] = [
    { href: '/', texto: 'Inicio' },
    { href: '/polizas', texto: 'Pólizas' },
    { href: '/clientes', texto: 'Clientes' },
    { href: '/emision', texto: 'Nueva emisión' },
  ];
  // La cartera y la tabla de comisiones son solo de gerencia.
  if (sesion.rol === 'ADMIN') {
    enlaces.push({ href: '/cartera', texto: 'Cartera por cobrar' });
    enlaces.push({ href: '/comisiones', texto: 'Tabla de comisiones' });
    enlaces.push({ href: '/usuarios', texto: 'Usuarios' });
  }
  enlaces.push({ href: '/perfil', texto: 'Mi cuenta' });

  return (
    <div className="marco">
      <aside className="barra">
        <div className="marca">
          Financial Freedom
          <small>Pólizas y cartera</small>
        </div>

        <Nav enlaces={enlaces} />

        <div className="pie-barra">
          <div>{sesion.nombre}</div>
          <div className="rol">{ETIQUETA_ROL[sesion.rol] ?? sesion.rol}</div>
          <form action={salir} style={{ marginTop: 10 }}>
            <button type="submit" className="secundario" style={{ padding: '6px 12px' }}>
              Salir
            </button>
          </form>
        </div>
      </aside>

      <main className="contenido">{children}</main>
    </div>
  );
}
