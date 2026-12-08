// Campos personalizados: lo que hace que el mismo CRM sirva para autos,
// seguros o cualquier otra cosa. Logica pura, sin servidor, para poder
// probarla sola (tests/campos.test.ts).
//
// Regla de seguridad: un campo sensible que el rol no puede ver no debe
// llegar al navegador. Por eso los valores se RECORTAN al armar el modelo de
// vista (recortar) y, al guardar, los valores sensibles que el usuario no veia
// se conservan tal cual (fusionar): no ver un campo no puede significar
// borrarlo por accidente.

export const TIPOS_CAMPO = {
  TEXTO: 'Texto corto',
  TEXTO_LARGO: 'Texto largo',
  NUMERO: 'Número',
  MONEDA: 'Moneda',
  FECHA: 'Fecha',
  SI_NO: 'Sí / No',
  LISTA: 'Lista (una opción)',
  MULTIPLE: 'Lista (varias opciones)',
  EMAIL: 'Correo',
  TELEFONO: 'Teléfono',
  URL: 'Enlace',
} as const;

export type TipoCampo = keyof typeof TIPOS_CAMPO;

export const ENTIDADES = {
  CONTACTO: 'Contactos',
  OPORTUNIDAD: 'Oportunidades',
  PRODUCTO: 'Productos',
  COMPANIA: 'Compañías',
} as const;

export type Entidad = keyof typeof ENTIDADES;

export interface DefCampo {
  clave: string;
  etiqueta: string;
  tipo: TipoCampo;
  opciones: string[];
  obligatorio: boolean;
  sensible: boolean;
  ayuda?: string | null;
}

export type ValorCampo = string | number | boolean | string[];
export type Valores = Record<string, ValorCampo>;

/** Lo que llega de un formulario: un texto, o varios para MULTIPLE. */
export type Entrada = Record<string, string | string[] | undefined>;

export function esTipoCampo(v: string): v is TipoCampo {
  return v in TIPOS_CAMPO;
}

export function esEntidad(v: string): v is Entidad {
  return v in ENTIDADES;
}

/** Convierte una etiqueta en una clave estable: "Año del modelo" -> "anio_del_modelo". */
export function claveDesdeEtiqueta(etiqueta: string): string {
  return etiqueta
    .toLowerCase()
    .replace(/ñ/g, 'ni')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

/** Campos que este rol puede ver. */
export function visibles(defs: DefCampo[], verSensibles: boolean): DefCampo[] {
  return verSensibles ? defs : defs.filter((d) => !d.sensible);
}

/** Deja solo los valores de los campos visibles. Usar SIEMPRE antes de mandar datos a la vista. */
export function recortar(valores: unknown, defsVisibles: DefCampo[]): Valores {
  const fuente = esObjeto(valores) ? valores : {};
  const salida: Valores = {};
  for (const d of defsVisibles) {
    const v = fuente[d.clave];
    if (v !== undefined && v !== null) salida[d.clave] = v as ValorCampo;
  }
  return salida;
}

/**
 * Valores a guardar: lo nuevo para los campos que el usuario podia editar y lo
 * anterior para todo lo demas (campos sensibles ocultos, campos borrados de la
 * configuracion pero con datos historicos).
 */
export function fusionar(anteriores: unknown, nuevos: Valores, defsEditables: DefCampo[]): Valores {
  const base: Valores = esObjeto(anteriores) ? { ...(anteriores as Valores) } : {};
  for (const d of defsEditables) {
    if (d.clave in nuevos) base[d.clave] = nuevos[d.clave];
    else delete base[d.clave];
  }
  return base;
}

export interface Lectura {
  valores: Valores;
  errores: Record<string, string>;
}

/** Valida y convierte lo que llega del formulario segun el tipo de cada campo. */
export function leerValores(defs: DefCampo[], entrada: Entrada): Lectura {
  const valores: Valores = {};
  const errores: Record<string, string> = {};

  for (const d of defs) {
    const crudo = entrada[d.clave];

    if (d.tipo === 'MULTIPLE') {
      const lista = (Array.isArray(crudo) ? crudo : crudo ? [crudo] : [])
        .map((s) => s.trim())
        .filter(Boolean);
      const invalida = lista.find((o) => !d.opciones.includes(o));
      if (invalida) errores[d.clave] = `"${invalida}" no es una opción de ${d.etiqueta}`;
      else if (lista.length) valores[d.clave] = lista;
      else if (d.obligatorio) errores[d.clave] = `${d.etiqueta} es obligatorio`;
      continue;
    }

    const texto = (Array.isArray(crudo) ? crudo[0] : crudo)?.trim() ?? '';
    if (texto === '') {
      if (d.obligatorio) errores[d.clave] = `${d.etiqueta} es obligatorio`;
      continue;
    }

    const r = convertir(d, texto);
    if (typeof r === 'object' && r !== null && 'error' in r) errores[d.clave] = r.error;
    else valores[d.clave] = r as ValorCampo;
  }

  return { valores, errores };
}

function convertir(d: DefCampo, texto: string): ValorCampo | { error: string } {
  switch (d.tipo) {
    case 'NUMERO':
    case 'MONEDA': {
      const n = Number(texto.replace(/\s/g, '').replace(',', '.'));
      if (!Number.isFinite(n)) return { error: `${d.etiqueta} debe ser un número` };
      return d.tipo === 'MONEDA' ? Math.round(n * 100) / 100 : n;
    }
    case 'FECHA': {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(texto) || Number.isNaN(Date.parse(texto))) {
        return { error: `${d.etiqueta} debe ser una fecha válida` };
      }
      return texto;
    }
    case 'SI_NO':
      if (texto === 'si') return true;
      if (texto === 'no') return false;
      return { error: `${d.etiqueta}: responde sí o no` };
    case 'LISTA':
      if (!d.opciones.includes(texto)) return { error: `"${texto}" no es una opción de ${d.etiqueta}` };
      return texto;
    case 'EMAIL':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(texto)) return { error: `${d.etiqueta}: correo inválido` };
      return texto.toLowerCase();
    case 'URL':
      try {
        const u = new URL(/^https?:\/\//i.test(texto) ? texto : `https://${texto}`);
        return u.toString();
      } catch {
        return { error: `${d.etiqueta}: enlace inválido` };
      }
    default:
      return texto.slice(0, d.tipo === 'TEXTO_LARGO' ? 5000 : 300);
  }
}

/** Texto para mostrar un valor en tablas y fichas. */
export function mostrar(d: DefCampo, v: ValorCampo | undefined, moneda = 'USD'): string {
  if (v === undefined || v === '') return '—';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'boolean') return v ? 'Sí' : 'No';
  if (d.tipo === 'MONEDA' && typeof v === 'number') {
    return new Intl.NumberFormat('es-EC', { style: 'currency', currency: moneda }).format(v);
  }
  if (d.tipo === 'FECHA' && typeof v === 'string') {
    return new Intl.DateTimeFormat('es-EC', { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(v));
  }
  return String(v);
}

/** Valor tal como va dentro de un input del formulario. */
export function valorDeInput(v: ValorCampo | undefined): string {
  if (v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'si' : 'no';
  if (Array.isArray(v)) return v.join(', ');
  return String(v);
}

function esObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
