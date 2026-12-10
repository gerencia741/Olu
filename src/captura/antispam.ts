// Defensas de lo que se llena desde afuera sin sesión (formularios y reservas):
//  - una ficha firmada con la hora en que se mostró el formulario: los robots
//    que envían al instante, o reusan una ficha vieja, quedan fuera;
//  - un campo trampa que una persona no ve y un robot suele llenar;
//  - un tope de envíos por dirección IP.

import { createHmac, timingSafeEqual } from 'node:crypto';
export { CAMPO_TRAMPA } from './reglas.ts';

const MINIMO_MS = 2_000;
const MAXIMO_MS = 24 * 3_600_000;


function firma(secreto: string, texto: string): string {
  return createHmac('sha256', secreto).update(`ficha:${texto}`).digest('base64url');
}

export function crearFicha(secreto: string, ahora: number): string {
  return `${ahora}.${firma(secreto, String(ahora))}`;
}

export type MotivoFicha = 'ok' | 'invalida' | 'rapida' | 'vencida';

export function revisarFicha(ficha: string, secreto: string, ahora: number): MotivoFicha {
  const [ts, f] = ficha.split('.');
  if (!ts || !f || !/^\d+$/.test(ts)) return 'invalida';
  const esperada = Buffer.from(firma(secreto, ts));
  const recibida = Buffer.from(f);
  if (esperada.length !== recibida.length || !timingSafeEqual(esperada, recibida)) return 'invalida';
  const edad = ahora - Number(ts);
  if (edad < MINIMO_MS) return 'rapida';
  if (edad > MAXIMO_MS) return 'vencida';
  return 'ok';
}

/** Tope de envíos por clave (IP + formulario) en una ventana de tiempo. En memoria, por servidor. */
export class Limitador {
  private golpes = new Map<string, number[]>();
  private maximo: number;
  private ventanaMs: number;
  constructor(maximo: number, ventanaMs: number) {
    this.maximo = maximo;
    this.ventanaMs = ventanaMs;
  }

  permitir(clave: string, ahora: number): boolean {
    const recientes = (this.golpes.get(clave) ?? []).filter((t) => ahora - t < this.ventanaMs);
    if (recientes.length >= this.maximo) {
      this.golpes.set(clave, recientes);
      return false;
    }
    recientes.push(ahora);
    this.golpes.set(clave, recientes);
    // Que el mapa no crezca sin fin.
    if (this.golpes.size > 10_000) {
      for (const [k, v] of this.golpes) if (!v.some((t) => ahora - t < this.ventanaMs)) this.golpes.delete(k);
    }
    return true;
  }
}
