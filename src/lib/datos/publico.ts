import 'server-only';
// Lo común a todo lo que se llena desde afuera, sin sesión: formularios,
// páginas de captura y reservas de citas.
//
// - La empresa sale del enlace (/f/<empresa>/...), nunca del contenido.
// - Un contacto que ya existe (mismo correo o teléfono) solo se completa: lo
//   que alguien escribe desde afuera nunca pisa lo que el equipo ya tiene.

import { headers } from 'next/headers';
import { comoEmpresa, comoSistema, type Tx } from '../db.ts';
import { empresaAlDia } from './suscripcion.ts';
import { buscarContacto } from './conversaciones.ts';
import { registrarEvento } from './actividades.ts';
import { CAMPO_TRAMPA, crearFicha, Limitador, revisarFicha } from '@/captura/antispam.ts';
import { esCorreo, soloDigitos } from '@/canales/comun.ts';
import type { Valores } from '@/nucleo/campos.ts';

export interface EmpresaPublica {
  id: string;
  nombre: string;
  zonaHoraria: string;
}

/** Única lectura sin empresa fija: de qué empresa es el enlace. */
export async function empresaPorSlug(slug: string): Promise<EmpresaPublica | null> {
  if (!/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const e = await comoSistema((tx) => tx.empresa.findUnique({ where: { slug }, select: { id: true, nombre: true, zonaHoraria: true } }));
  if (!e) return null;
  // Una cuenta bloqueada no recibe formularios, citas ni visitas: como si no existiera.
  return (await comoEmpresa(e.id, empresaAlDia)).alDia ? e : null;
}

function secreto(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('Falta SESSION_SECRET');
  return s;
}

/** Se pone en el formulario al mostrarlo. */
export function fichaNueva(): string {
  return crearFicha(secreto(), Date.now());
}

// 8 envíos cada 10 minutos por IP y formulario: de sobra para una persona.
const limitador = new Limitador(8, 10 * 60_000);

export async function ipDelPedido(): Promise<string> {
  const h = await headers();
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'sin-ip';
}

/**
 * Filtra robots y abusos. Devuelve un error para mostrar, o null si pasa. A un
 * robot (campo trampa lleno) se le responde como si todo hubiera salido bien.
 */
export async function revisarEnvio(datos: FormData, destino: string): Promise<{ error: string } | { robot: true } | null> {
  if (String(datos.get(CAMPO_TRAMPA) ?? '')) return { robot: true };
  const ficha = revisarFicha(String(datos.get('ficha') ?? ''), secreto(), Date.now());
  if (ficha === 'rapida') return { error: 'Espera un momento y vuelve a enviar.' };
  if (ficha === 'vencida') return { error: 'El formulario se venció. Recarga la página e inténtalo otra vez.' };
  if (ficha === 'invalida') return { error: 'No se pudo enviar. Recarga la página e inténtalo otra vez.' };
  if (!limitador.permitir(`${await ipDelPedido()}|${destino}`, Date.now())) {
    return { error: 'Demasiados envíos seguidos. Espera unos minutos.' };
  }
  return null;
}

export interface DatosPersona {
  nombres: string;
  apellidos: string;
  email: string | null;
  telefono: string | null;
  campos: Valores;
  etiquetas: string[];
}

/** Revisa nombre, correo y teléfono escritos desde afuera. */
export function leerPersona(datos: FormData): { error: string } | Omit<DatosPersona, 'campos' | 'etiquetas'> {
  const t = (k: string, max: number) => String(datos.get(k) ?? '').trim().slice(0, max);
  const nombres = t('nombres', 120);
  const apellidos = t('apellidos', 120);
  const email = t('email', 200).toLowerCase() || null;
  const telefono = t('telefono', 40) || null;
  if (!nombres) return { error: 'Escribe tu nombre.' };
  if (email && !esCorreo(email)) return { error: 'Revisa el correo: parece incompleto.' };
  if (telefono && soloDigitos(telefono).length < 7) return { error: 'Revisa el teléfono: parece incompleto.' };
  return { nombres, apellidos, email, telefono };
}

/**
 * Busca al contacto por correo o teléfono; si no está, lo crea. Si está, solo
 * llena lo que tenía vacío y suma etiquetas.
 */
export async function contactoDesdeAfuera(
  tx: Tx,
  empresaId: string,
  d: DatosPersona,
  op: { responsableId: string | null; origen: string; detalle: string },
): Promise<{ id: string; nuevo: boolean }> {
  const existente =
    (d.email ? await buscarContacto(tx, d.email) : null) ?? (d.telefono ? await buscarContacto(tx, d.telefono) : null);
  const sistema = { empresaId, membresiaId: null };

  if (existente) {
    const c = await tx.contacto.findUniqueOrThrow({ where: { id: existente } });
    const previos = (c.campos && typeof c.campos === 'object' && !Array.isArray(c.campos) ? c.campos : {}) as Valores;
    const campos: Valores = { ...previos };
    for (const [k, v] of Object.entries(d.campos)) if (campos[k] === undefined || campos[k] === '') campos[k] = v;
    const etiquetas = [...c.etiquetas];
    for (const e of d.etiquetas) if (!etiquetas.some((x) => x.toLowerCase() === e.toLowerCase())) etiquetas.push(e);
    await tx.contacto.update({
      where: { id: c.id },
      data: {
        apellidos: c.apellidos || d.apellidos,
        email: c.email ?? d.email,
        telefono: c.telefono ?? d.telefono,
        propietarioId: c.propietarioId ?? op.responsableId,
        campos,
        etiquetas,
      },
    });
    await registrarEvento(sistema, tx, { contactoId: c.id, titulo: op.origen, detalle: op.detalle });
    return { id: c.id, nuevo: false };
  }

  const c = await tx.contacto.create({
    data: {
      empresaId,
      nombres: d.nombres,
      apellidos: d.apellidos,
      email: d.email,
      telefono: d.telefono,
      origen: op.origen,
      etiquetas: d.etiquetas,
      campos: d.campos,
      propietarioId: op.responsableId,
    },
    select: { id: true },
  });
  await registrarEvento(sistema, tx, { contactoId: c.id, titulo: 'Contacto creado', detalle: `${op.origen}. ${op.detalle}`.trim() });
  return { id: c.id, nuevo: true };
}
