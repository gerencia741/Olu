import Link from 'next/link';
import { planesPublicos } from '@/lib/datos/suscripcion.ts';
import { dolares, DIAS_PRUEBA } from '@/plataforma/planes.ts';
import { Logotipo } from '@/componentes/Logo.tsx';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Planes y precios · olú' };

export default async function PaginaPrecios() {
  const planes = await planesPublicos();
  return (
    <main className="precios-publico">
      <header>
        <Logotipo alto={40} tono="oscuro" />
        <Link href="/login">Entrar</Link>
      </header>
      <h1>Un CRM que se adapta a lo que vendes</h1>
      <p className="lema">
        Contactos, oportunidades, agenda, WhatsApp y correo en un solo lugar. Pagas por usuario, cada mes. {DIAS_PRUEBA} días
        gratis, sin tarjeta.
      </p>
      <ul className="planes">
        {planes.map((p) => (
          <li key={p.codigo} className="panel">
            <h3>{p.nombre}</h3>
            <p className="precio">
              {dolares(p.precioUsuario)} <small>por usuario al mes</small>
            </p>
            <p>{p.descripcion}</p>
            <ul className="incluye">
              <li>{p.maxUsuarios == null ? 'Usuarios sin tope' : `Hasta ${p.maxUsuarios} usuarios`}</li>
              <li className={p.automatizaciones ? '' : 'no'}>Automatizaciones y campañas</li>
              <li className={p.modulos ? '' : 'no'}>Módulos por industria</li>
            </ul>
            <Link href={`/registro?plan=${p.codigo}`} className="boton">
              Probar gratis
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
