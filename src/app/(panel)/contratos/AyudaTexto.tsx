import { VARIABLES_CONTRATO } from '@/contratos/reglas.ts';

/** Cómo se escribe el texto de un contrato y qué datos se pueden poner. */
export function AyudaTexto({ campos, conVariables }: { campos: { clave: string; etiqueta: string }[]; conVariables: boolean }) {
  return (
    <details className="ayuda-contrato">
      <summary>Cómo dar formato{conVariables ? ' y qué datos se llenan solos' : ''}</summary>
      <ul>
        <li>
          <code># Título</code> y <code>## Sección</code> en su propia línea.
        </li>
        <li>
          <code>- punto</code> para una lista; <code>**texto**</code> para negrita.
        </li>
        <li>Una línea en blanco separa los párrafos.</li>
      </ul>
      {conVariables && (
        <>
          <p>Al crear el contrato, esto se reemplaza por los datos del contacto:</p>
          <ul className="variables-contrato">
            {Object.entries(VARIABLES_CONTRATO).map(([v, d]) => (
              <li key={v}>
                <code>{`{{${v}}}`}</code> {d}
              </li>
            ))}
            {campos.map((c) => (
              <li key={c.clave}>
                <code>{`{{${c.clave}}}`}</code> {c.etiqueta}
              </li>
            ))}
          </ul>
          <p className="tenue">Si un dato no existe (por ejemplo, el contacto no tiene teléfono), queda la variable y hay que escribirlo antes de mandar.</p>
        </>
      )}
    </details>
  );
}
