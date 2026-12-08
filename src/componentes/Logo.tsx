// Marca olú. Dibujada en SVG para que se vea nítida en cualquier tamaño.

const CREMA = '#FAF5F1';
const ROSA = '#F5C8DC';
const MORADO = '#2C1A4B';

/** Logotipo "olú". `tono` claro para fondos oscuros, oscuro para fondos claros. */
export function Logotipo({ alto = 28, tono = 'claro' }: { alto?: number; tono?: 'claro' | 'oscuro' }) {
  const letras = tono === 'claro' ? CREMA : MORADO;
  return (
    <svg
      viewBox="150 150 1030 700"
      height={alto}
      width={(alto * 1030) / 700}
      role="img"
      aria-label="olú"
      style={{ display: 'block' }}
    >
      <g fill="none" stroke={letras} strokeWidth="104" strokeLinecap="round">
        <circle cx="360" cy="640" r="148" />
        <path d="M660 272V788" />
        <path d="M820 492V645A148 148 0 0 0 1116 645V492" />
      </g>
      <path d="M1000 328L1088 208" stroke={ROSA} strokeWidth="104" strokeLinecap="round" />
    </svg>
  );
}
