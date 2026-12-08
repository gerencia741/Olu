import Link from 'next/link';
import { exigirSesion } from '@/lib/permisos.ts';
import { cargarPanel } from '@/lib/consultas.ts';
import { dinero, fecha, ETIQUETA_ESTADO } from '@/lib/formato.ts';

export const dynamic = 'force-dynamic';

function Tarjeta({
  rotulo,
  valor,
  nota,
  destacada,
}: {
  rotulo: string;
  valor: string;
  nota?: string;
  destacada?: boolean;
}) {
  return (
    <div className={destacada ? 'tarjeta destacada' : 'tarjeta'}>
      <div className="rotulo">{rotulo}</div>
      <div className="valor">{valor}</div>
      {nota && <div className="nota">{nota}</div>}
    </div>
  );
}

export default async function Inicio() {
  const sesion = await exigirSesion();
  const { totales, polizas } = await cargarPanel(sesion);
  const recientes = polizas.slice(0, 8);

  return (
    <>
      <div className="encabezado-pagina">
        <div>
          <h1>Hola, {sesion.nombre}</h1>
          <p className="subtitulo">
            {sesion.rol === 'ADMIN'
              ? 'Producción y cartera de toda la empresa.'
              : sesion.rol === 'COACH'
                ? 'Producción de tu equipo.'
                : 'Tu producción.'}
          </p>
        </div>
        <Link href="/emision" className="boton">
          Cargar emisión
        </Link>
      </div>

      <div className="tarjetas">
        <Tarjeta
          rotulo="Pólizas vigentes"
          valor={String(totales.polizasVigentes)}
          nota={
            totales.polizasCaidas > 0
              ? `${totales.polizasCaidas} caída${totales.polizasCaidas === 1 ? '' : 's'}`
              : 'Ninguna caída'
          }
        />
        <Tarjeta
          rotulo="Inversión a 5 años"
          valor={dinero(totales.inversionPeriodoComisionable)}
          nota="Lo que aportan los clientes vigentes en el período comisionable"
        />

        {totales.comisiones && (
          <>
            <Tarjeta
              rotulo="Comisión esperada"
              valor={dinero(totales.comisiones.esperada)}
              nota="Total que Investors pagará a FF"
            />
            <Tarjeta
              rotulo="Ya depositado"
              valor={dinero(totales.comisiones.cobrada)}
              nota="Registrado por gerencia"
            />
            <Tarjeta
              destacada
              rotulo="Cartera por cobrar"
              valor={dinero(totales.comisiones.porCobrar)}
              nota={`${dinero(totales.comisiones.devengadaPorCobrar)} ya devengado y sin depositar`}
            />
          </>
        )}
      </div>

      <h2>Últimas pólizas</h2>
      <div className="panel">
        {recientes.length === 0 ? (
          <p className="vacio">
            Todavía no hay pólizas cargadas. <Link href="/emision">Carga la primera</Link>.
          </p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Póliza</th>
                <th>Cliente</th>
                <th>Producto</th>
                <th className="num">Aporte</th>
                <th>Emisión</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {recientes.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/polizas/${p.id}`}>{p.numeroPoliza}</Link>
                  </td>
                  <td>{p.clienteNombre}</td>
                  <td>{p.productoNombre}</td>
                  <td className="num">{dinero(p.prima)}</td>
                  <td>{fecha(p.fechaEmision)}</td>
                  <td>
                    <span className={`etiqueta ${p.estado}`}>{ETIQUETA_ESTADO[p.estado]}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
