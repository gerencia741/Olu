import type { TipoCanal } from '@/canales/comun.ts';

const LETRA: Record<TipoCanal, string> = { WHATSAPP: 'W', CORREO: '@', PRUEBA: 'P' };
const NOMBRE: Record<TipoCanal, string> = { WHATSAPP: 'WhatsApp', CORREO: 'Correo', PRUEBA: 'Canal de prueba' };

export function IconoCanal({ tipo }: { tipo: TipoCanal }) {
  return (
    <span className={`icono-canal ${tipo}`} title={NOMBRE[tipo]} aria-label={NOMBRE[tipo]} role="img">
      {LETRA[tipo]}
    </span>
  );
}
