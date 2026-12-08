import { valorDeInput, type DefCampo, type Valores } from '@/nucleo/campos.ts';

/** Inputs de los campos personalizados. Cada uno se llama "campo.<clave>". */
export function CamposFormulario({ defs, valores = {} }: { defs: DefCampo[]; valores?: Valores }) {
  if (!defs.length) return null;
  return (
    <div className="grupo-campos">
      {defs.map((d) => {
        const nombre = `campo.${d.clave}`;
        const id = `c-${d.clave}`;
        const v = valores[d.clave];
        return (
          <div className="campo" key={d.clave}>
            <label htmlFor={id}>
              {d.etiqueta}
              {d.obligatorio && ' *'}
              {d.sensible && <span className="candado" title="Campo sensible: solo lo ven algunos roles"> · confidencial</span>}
            </label>
            {entrada(d, nombre, id, v)}
            {d.ayuda && <span className="ayuda">{d.ayuda}</span>}
          </div>
        );
      })}
    </div>
  );
}

function entrada(d: DefCampo, nombre: string, id: string, v: Valores[string] | undefined) {
  const inicial = valorDeInput(v);
  switch (d.tipo) {
    case 'TEXTO_LARGO':
      return <textarea id={id} name={nombre} rows={3} defaultValue={inicial} />;
    case 'NUMERO':
      return <input id={id} name={nombre} type="number" step="any" defaultValue={inicial} />;
    case 'MONEDA':
      return <input id={id} name={nombre} type="number" step="0.01" min="0" defaultValue={inicial} />;
    case 'FECHA':
      return <input id={id} name={nombre} type="date" defaultValue={inicial} />;
    case 'EMAIL':
      return <input id={id} name={nombre} type="email" defaultValue={inicial} />;
    case 'TELEFONO':
      return <input id={id} name={nombre} type="tel" defaultValue={inicial} />;
    case 'URL':
      return <input id={id} name={nombre} type="url" defaultValue={inicial} />;
    case 'SI_NO':
      return (
        <select id={id} name={nombre} defaultValue={inicial}>
          <option value="">—</option>
          <option value="si">Sí</option>
          <option value="no">No</option>
        </select>
      );
    case 'LISTA':
      return (
        <select id={id} name={nombre} defaultValue={inicial}>
          <option value="">—</option>
          {d.opciones.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    case 'MULTIPLE': {
      const marcadas = Array.isArray(v) ? v : [];
      return (
        <div className="opciones" id={id}>
          {d.opciones.map((o) => (
            <label key={o} className="opcion">
              <input type="checkbox" name={nombre} value={o} defaultChecked={marcadas.includes(o)} /> {o}
            </label>
          ))}
        </div>
      );
    }
    default:
      return <input id={id} name={nombre} defaultValue={inicial} />;
  }
}
