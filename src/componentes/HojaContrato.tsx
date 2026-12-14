import { bloques, huellaCorta, type Trozo } from '@/contratos/reglas.ts';
import { mostrarFechaHora } from '@/nucleo/fechas.ts';
import { fechaEn } from '@/lib/formato.ts';

// La hoja de un contrato, igual para el equipo y para el cliente. Se imprime (o
// se guarda como PDF) desde el navegador, con la firma y el registro al pie.
// El texto nunca se inserta como HTML: solo **negrita**, títulos y listas.

export interface DatosHojaContrato {
  numero: string;
  titulo: string;
  cuerpo: string;
  empresa: string;
  cliente: string;
  zona: string;
  enviadoEn: Date | null;
  venceEn: Date | null;
  huella: string | null;
  firma: { nombre: string; imagen: string | null; fecha: Date; ip: string | null } | null;
}

function Linea({ trozos }: { trozos: Trozo[] }) {
  return (
    <>
      {trozos.map((t, i) => (t.negrita ? <strong key={i}>{t.texto}</strong> : <span key={i}>{t.texto}</span>))}
    </>
  );
}

export function TextoContrato({ cuerpo }: { cuerpo: string }) {
  return (
    <div className="texto-contrato">
      {bloques(cuerpo).map((b, i) => {
        if (b.tipo === 'lista')
          return (
            <ul key={i}>
              {b.puntos.map((p, j) => (
                <li key={j}>
                  <Linea trozos={p} />
                </li>
              ))}
            </ul>
          );
        if (b.tipo === 'titulo')
          return (
            <h2 key={i}>
              <Linea trozos={b.trozos} />
            </h2>
          );
        if (b.tipo === 'seccion')
          return (
            <h3 key={i}>
              <Linea trozos={b.trozos} />
            </h3>
          );
        return (
          <p key={i}>
            <Linea trozos={b.trozos} />
          </p>
        );
      })}
    </div>
  );
}

export function HojaContrato({ d }: { d: DatosHojaContrato }) {
  return (
    <article className="hoja-doc hoja-contrato">
      <header>
        <div>
          <strong className="hoja-empresa">{d.empresa}</strong>
          <div className="tenue">Para: {d.cliente}</div>
        </div>
        <div className="hoja-numero">
          <div>Contrato</div>
          <strong>{d.numero}</strong>
          {d.enviadoEn && <div className="tenue">{fechaEn(d.enviadoEn, d.zona)}</div>}
          {d.venceEn && !d.firma && <div className="tenue">Firmar hasta el {fechaEn(d.venceEn, d.zona)}</div>}
        </div>
      </header>
      {!d.cuerpo.trimStart().startsWith('# ') && d.titulo && <h2>{d.titulo}</h2>}
      <TextoContrato cuerpo={d.cuerpo} />

      <section className="firmas-contrato">
        <div className="bloque-firma">
          {d.firma?.imagen ? <img src={d.firma.imagen} alt={`Firma de ${d.firma.nombre}`} /> : <div className="espacio-firma" />}
          <div className="linea-firma">{d.firma ? d.firma.nombre : d.cliente}</div>
          <div className="tenue">El cliente</div>
        </div>
      </section>

      {d.firma && (
        <footer className="registro-firma">
          <strong>Registro de la firma electrónica</strong>
          <div>
            Firmado por {d.firma.nombre} el {mostrarFechaHora(d.firma.fecha, d.zona)} ({d.zona})
            {d.firma.ip ? `, desde la IP ${d.firma.ip}` : ''}.
          </div>
          {d.huella && (
            <div>
              Huella del texto (SHA-256): <code title={d.huella}>{d.huella}</code>
            </div>
          )}
        </footer>
      )}
      {!d.firma && d.huella && <p className="tenue registro-firma">Código del documento: {huellaCorta(d.huella)}</p>}
    </article>
  );
}
