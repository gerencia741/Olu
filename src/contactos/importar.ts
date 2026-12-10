// Importar contactos desde un CSV: qué columna es cada dato, cómo se limpian
// los valores y qué fila se puede importar. Lógica pura.

import type { DefCampo, Valores } from '../nucleo/campos.ts';
import { leerValores } from '../nucleo/campos.ts';
import { esCorreo, normalizarCorreo, soloDigitos } from '../canales/comun.ts';

export const MAX_FILAS = 5000;

export const DESTINOS_BASE = {
  nombres: 'Nombres',
  apellidos: 'Apellidos',
  nombre_completo: 'Nombre completo (se separa solo)',
  email: 'Correo',
  telefono: 'Teléfono',
  origen: 'Origen',
  etiquetas: 'Etiquetas',
  responsable: 'Responsable (nombre o correo)',
} as const;

export type DestinoBase = keyof typeof DESTINOS_BASE;
/** Un dato base, un campo personalizado ("campo:<clave>") o nada (""). */
export type Destino = DestinoBase | `campo:${string}` | '';

const SINONIMOS: Record<DestinoBase, string[]> = {
  nombres: ['nombre', 'nombres', 'first name', 'firstname', 'primer nombre', 'given name'],
  apellidos: ['apellido', 'apellidos', 'last name', 'lastname', 'surname', 'family name'],
  nombre_completo: ['nombre completo', 'full name', 'name', 'cliente', 'contacto', 'razon social'],
  email: ['correo', 'email', 'e mail', 'mail', 'correo electronico', 'email address'],
  telefono: ['telefono', 'celular', 'movil', 'whatsapp', 'phone', 'mobile', 'telefono movil', 'numero', 'cel'],
  origen: ['origen', 'fuente', 'source', 'canal', 'lead source'],
  etiquetas: ['etiquetas', 'etiqueta', 'tags', 'tag'],
  responsable: ['responsable', 'asesor', 'vendedor', 'owner', 'assigned to', 'asignado', 'asignado a'],
};

/** "Teléfono Móvil" -> "telefono movil" */
export function normalizarEncabezado(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[_\-.:]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Destino más probable para cada encabezado; nunca dos columnas al mismo destino. */
export function adivinarDestinos(encabezados: string[], defs: Pick<DefCampo, 'clave' | 'etiqueta'>[]): Destino[] {
  const usados = new Set<string>();
  return encabezados.map((e) => {
    const n = normalizarEncabezado(e);
    let d: Destino = '';
    for (const [destino, lista] of Object.entries(SINONIMOS) as [DestinoBase, string[]][]) {
      if (lista.includes(n)) {
        d = destino;
        break;
      }
    }
    if (!d) {
      const def = defs.find((x) => normalizarEncabezado(x.etiqueta) === n || normalizarEncabezado(x.clave) === n);
      if (def) d = `campo:${def.clave}`;
    }
    if (d && usados.has(d)) return '';
    if (d) usados.add(d);
    return d;
  });
}

/** "Ana María Pérez Gómez" -> nombres "Ana María", apellidos "Pérez Gómez". */
export function separarNombre(completo: string): { nombres: string; apellidos: string } {
  const p = completo.trim().split(/\s+/).filter(Boolean);
  if (p.length <= 1) return { nombres: p[0] ?? '', apellidos: '' };
  if (p.length === 2) return { nombres: p[0], apellidos: p[1] };
  if (p.length === 3) return { nombres: p[0], apellidos: `${p[1]} ${p[2]}` };
  return { nombres: p.slice(0, p.length - 2).join(' '), apellidos: p.slice(-2).join(' ') };
}

/** Lo que Excel guarda a su manera, llevado a lo que espera cada tipo de campo. */
export function normalizarValor(d: DefCampo, crudo: string): string | string[] {
  const t = crudo.trim().replace(/^'/, '');
  if (!t) return '';
  switch (d.tipo) {
    case 'FECHA': {
      // dd/mm/aaaa (como se escribe en Latinoamérica) o aaaa-mm-dd.
      const a = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t);
      const b = /^(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})/.exec(t);
      const f = a ? [a[3], a[2], a[1]] : b ? [b[1], b[2], b[3]] : null;
      if (!f) return t;
      const iso = `${f[0]}-${f[1].padStart(2, '0')}-${f[2].padStart(2, '0')}`;
      // Un 31/02 no existe: se deja tal cual para que salga como error.
      const d = new Date(`${iso}T00:00:00Z`);
      return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : t;
    }
    case 'SI_NO': {
      const n = normalizarEncabezado(t);
      if (['si', 'yes', 'true', 'verdadero', '1', 'x'].includes(n)) return 'si';
      if (['no', 'false', 'falso', '0'].includes(n)) return 'no';
      return t;
    }
    case 'NUMERO':
    case 'MONEDA': {
      // "$1.234,50" o "1,234.50" -> "1234.50"
      let s = t.replace(/[^\d,.-]/g, '');
      if (s.includes(',') && s.includes('.')) {
        s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
      } else if (s.includes(',')) s = s.replace(',', '.');
      return s;
    }
    case 'LISTA':
      return d.opciones.find((o) => normalizarEncabezado(o) === normalizarEncabezado(t)) ?? t;
    case 'MULTIPLE':
      return t
        .split(/[;,|]/)
        .map((x) => x.trim())
        .filter(Boolean)
        .map((x) => d.opciones.find((o) => normalizarEncabezado(o) === normalizarEncabezado(x)) ?? x);
    default:
      return t;
  }
}

export interface Responsable {
  id: string;
  nombre: string;
  email: string;
}

export interface OpcionesImportacion {
  /** Se agrega a todos los contactos del archivo. */
  etiqueta: string;
  /** Si la fila no trae origen. */
  origen: string;
  /** Si la fila no trae responsable (o no se reconoce). */
  responsableId: string;
  /** Qué hacer con los que ya existen (mismo correo o teléfono). */
  duplicados: 'ACTUALIZAR' | 'SALTAR';
  /** Correr las automatizaciones de "contacto nuevo" con los creados. */
  automatizaciones: boolean;
}

export interface FilaImportable {
  fila: number;
  nombres: string;
  apellidos: string;
  email: string | null;
  telefono: string | null;
  origen: string | null;
  etiquetas: string[];
  responsableId: string | null;
  campos: Valores;
}

export interface Preparacion {
  filas: FilaImportable[];
  errores: { fila: number; motivo: string }[];
}

/**
 * Convierte las filas del archivo (sin el encabezado) en contactos listos
 * para guardar, o en errores con el número de fila de Excel.
 */
export function prepararFilas(
  filas: string[][],
  destinos: Destino[],
  defs: DefCampo[],
  responsables: Responsable[],
  op: OpcionesImportacion,
): Preparacion {
  const r: Preparacion = { filas: [], errores: [] };
  const vistos = new Map<string, number>();
  // En la importación ningún campo es obligatorio: se completa después.
  const defsLibres = defs.map((d) => ({ ...d, obligatorio: false }));
  const etiquetaExtra = op.etiqueta.trim();

  filas.forEach((celdas, i) => {
    const fila = i + 2; // 1 es el encabezado
    const v = (d: Destino) => {
      const k = destinos.indexOf(d);
      return k >= 0 ? (celdas[k] ?? '').trim().replace(/^'/, '') : '';
    };
    let nombres = v('nombres');
    let apellidos = v('apellidos');
    const completo = v('nombre_completo');
    if (completo && !nombres) ({ nombres, apellidos } = { ...separarNombre(completo), ...(apellidos ? { apellidos } : {}) });

    const correoCrudo = v('email');
    const email = correoCrudo ? normalizarCorreo(correoCrudo) : null;
    if (email && !esCorreo(email)) {
      r.errores.push({ fila, motivo: `Correo inválido: ${correoCrudo.slice(0, 60)}` });
      return;
    }
    const telCrudo = v('telefono');
    const telefono = telCrudo && soloDigitos(telCrudo).length >= 7 ? telCrudo.slice(0, 40) : null;
    if (telCrudo && !telefono) {
      r.errores.push({ fila, motivo: `Teléfono incompleto: ${telCrudo.slice(0, 40)}` });
      return;
    }
    if (!nombres) nombres = email ? email.split('@')[0] : telefono ?? '';
    if (!nombres) {
      r.errores.push({ fila, motivo: 'Sin nombre, correo ni teléfono' });
      return;
    }

    const clave = email ?? (telefono ? soloDigitos(telefono).slice(-9) : null);
    if (clave && vistos.has(clave)) {
      r.errores.push({ fila, motivo: `Repetido en el archivo (igual a la fila ${vistos.get(clave)})` });
      return;
    }
    if (clave) vistos.set(clave, fila);

    const entrada: Record<string, string | string[]> = {};
    destinos.forEach((d, k) => {
      if (!d.startsWith('campo:')) return;
      const def = defs.find((x) => x.clave === d.slice(6));
      if (def) entrada[def.clave] = normalizarValor(def, celdas[k] ?? '');
    });
    const { valores, errores } = leerValores(defsLibres, entrada);
    if (Object.keys(errores).length) {
      r.errores.push({ fila, motivo: Object.values(errores).join('. ') });
      return;
    }

    const resp = v('responsable');
    const quien = resp
      ? responsables.find(
          (x) => normalizarEncabezado(x.nombre) === normalizarEncabezado(resp) || x.email.toLowerCase() === resp.toLowerCase(),
        )
      : null;

    const etiquetas = v('etiquetas')
      .split(/[;,|]/)
      .map((e) => e.trim())
      .filter(Boolean);
    if (etiquetaExtra) etiquetas.push(etiquetaExtra);

    r.filas.push({
      fila,
      nombres: nombres.slice(0, 120),
      apellidos: apellidos.slice(0, 120),
      email,
      telefono,
      origen: (v('origen') || op.origen.trim() || null)?.slice(0, 120) ?? null,
      etiquetas: [...new Set(etiquetas.map((e) => e.slice(0, 60)))].slice(0, 30),
      responsableId: quien?.id ?? (op.responsableId || null),
      campos: valores,
    });
  });
  return r;
}
