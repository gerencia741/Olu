// Reglas compartidas por todos los canales. Sin dependencias: se prueban solas.

export const TIPOS_CANAL = {
  WHATSAPP: 'WhatsApp',
  CORREO: 'Correo',
  MESSENGER: 'Facebook Messenger',
  INSTAGRAM: 'Instagram',
  PRUEBA: 'Prueba (no envía nada)',
} as const;
export type TipoCanal = keyof typeof TIPOS_CANAL;

export function esTipoCanal(v: string): v is TipoCanal {
  return v in TIPOS_CANAL;
}

/** Largo maximo de un mensaje de texto, por canal. */
export const LARGO_MAXIMO: Record<TipoCanal, number> = {
  WHATSAPP: 4096,
  CORREO: 50_000,
  MESSENGER: 2000,
  INSTAGRAM: 1000,
  PRUEBA: 4096,
};

/**
 * Messenger e Instagram: el cliente tiene que escribir primero (la empresa
 * solo responde) y no hay campañas. El contacto se reconoce por el id que da
 * Meta, no por teléfono ni correo.
 */
export function esRedSocial(t: TipoCanal): t is 'MESSENGER' | 'INSTAGRAM' {
  return t === 'MESSENGER' || t === 'INSTAGRAM';
}

/** Canales por los que se puede mandar una campaña. */
export const TIPOS_CAMPANA: TipoCanal[] = ['CORREO', 'WHATSAPP', 'PRUEBA'];

/** Solo digitos: así se guarda y se compara un numero de telefono. */
export function soloDigitos(telefono: string): string {
  return telefono.replace(/\D/g, '');
}

/**
 * ¿Es el mismo telefono? WhatsApp manda el numero internacional (593991234567)
 * y en el CRM suele estar el local (0991234567): se comparan los ultimos 9
 * digitos cuando ambos tienen al menos 9.
 */
export function mismoTelefono(a: string, b: string): boolean {
  const x = soloDigitos(a);
  const y = soloDigitos(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (x.length < 9 || y.length < 9) return false;
  return x.slice(-9) === y.slice(-9);
}

export function normalizarCorreo(correo: string): string {
  return correo.trim().toLowerCase();
}

export function esCorreo(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());
}

const VENTANA_WHATSAPP_MS = 24 * 60 * 60 * 1000;

/**
 * WhatsApp solo permite texto libre hasta 24 h despues del ultimo mensaje del
 * cliente. Fuera de esa ventana solo se pueden mandar plantillas aprobadas.
 */
export function ventanaAbierta(ultimoEntranteEn: Date | null, ahora: Date): boolean {
  if (!ultimoEntranteEn) return false;
  return ahora.getTime() - ultimoEntranteEn.getTime() < VENTANA_WHATSAPP_MS;
}

/** Cuanto falta para que se cierre la ventana, en minutos (0 si ya cerro). */
export function minutosDeVentana(ultimoEntranteEn: Date | null, ahora: Date): number {
  if (!ultimoEntranteEn) return 0;
  const resta = ultimoEntranteEn.getTime() + VENTANA_WHATSAPP_MS - ahora.getTime();
  return Math.max(0, Math.floor(resta / 60_000));
}

/**
 * Quita del correo la parte citada de mensajes anteriores ("El lun., ...
 * escribió:", "On ... wrote:", lineas que empiezan con ">", "-----Original
 * Message-----"), para que el hilo no repita todo en cada respuesta.
 */
export function quitarCitado(texto: string): string {
  const lineas = texto.replace(/\r\n/g, '\n').split('\n');
  const corte = lineas.findIndex(
    (l, i) =>
      /^\s*-{2,}\s*(Original Message|Mensaje original)\s*-{2,}/i.test(l) ||
      /^\s*(El|On)\s.+(escribió|wrote):\s*$/i.test(l) ||
      // Gmail parte la cabecera en dos lineas.
      (/^\s*(El|On)\s/i.test(l) && /(escribió|wrote):\s*$/i.test(lineas[i + 1] ?? '')) ||
      /^\s*De:\s.+/i.test(l) && /^\s*(Enviado|Fecha):/i.test(lineas[i + 1] ?? ''),
  );
  const utiles = (corte === -1 ? lineas : lineas.slice(0, corte)).filter((l) => !/^\s*>/.test(l));
  const limpio = utiles.join('\n').trim();
  return limpio || texto.trim();
}
