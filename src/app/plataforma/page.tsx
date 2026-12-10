import Link from 'next/link';
import { exigirAdminPlataforma, resumenPlataforma } from '@/lib/datos/plataforma.ts';
import { dolares, ESTADOS_SUSCRIPCION } from '@/plataforma/planes.ts';
import { plantillaDe } from '@/nucleo/plantillas.ts';
import { fecha } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

export default async function ConsolaEmpresas() {
  const { filas, totales } = await resumenPlataforma(await exigirAdminPlataforma());
  return (
    <>
      <h1>Empresas</h1>
      <div className="tarjetas compactas">
        <div className="tarjeta">
          <div className="rotulo">Ingreso mensual</div>
          <div className="valor">{dolares(totales.mensual)}</div>
          <div className="nota">{totales.pagando} empresa{totales.pagando === 1 ? "" : "s"} pagando</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">En prueba</div>
          <div className="valor">{totales.enPrueba}</div>
        </div>
        <div className="tarjeta">
          <div className="rotulo">Bloqueadas</div>
          <div className="valor">{totales.bloqueadas}</div>
          <div className="nota">de {totales.empresas} en total</div>
        </div>
      </div>

      <table className="tabla">
        <thead>
          <tr>
            <th>Empresa</th>
            <th>Plan</th>
            <th>Estado</th>
            <th>Usuarios</th>
            <th>Al mes</th>
            <th>Alta</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.id}>
              <td>
                <Link href={`/plataforma/empresas/${f.id}`}>
                  <strong>{f.nombre}</strong>
                </Link>
                <br />
                <small className="tenue">{plantillaDe(f.industria).nombre}</small>
              </td>
              <td>{f.plan}</td>
              <td>
                <span className={`estado-cuenta ${f.bloqueada ? 'bloqueada' : f.estado.toLowerCase()}`}>
                  {f.bloqueada && f.estado === 'PRUEBA' ? 'Prueba vencida' : f.bloqueada && f.estado === 'ACTIVA' ? 'Pago vencido' : ESTADOS_SUSCRIPCION[f.estado]}
                </span>
                {f.diasPrueba ? <small className="tenue"> · {f.diasPrueba} d</small> : null}
                {f.conStripe && <small className="tenue"> · Stripe</small>}
              </td>
              <td>{f.activos}</td>
              <td>{f.mensual ? dolares(f.mensual) : '—'}</td>
              <td>{fecha(f.creadoEn)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
