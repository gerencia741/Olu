import 'server-only';
import bcrypt from 'bcryptjs';
import { comoSistema } from '../db.ts';
import { urlBase } from '../stripe.ts';
import { enviarCorreoSistema } from '../correo-sistema.ts';
import { Limitador } from '@/captura/antispam.ts';
import { hashToken, nuevoToken, pareceToken, revisarClave, tokenVigente, type TipoToken } from '@/nucleo/tokens.ts';
import { ipDelPedido } from './publico.ts';

// Recuperar la clave y confirmar el correo. Corre como sistema: quien pide aún
// no tiene sesión, y los usuarios no son de una sola empresa.

// Por IP y por correo, para que nadie use el formulario para inundar un buzón.
const porIp = new Limitador(10, 15 * 60_000);
const porCorreo = new Limitador(3, 15 * 60_000);

async function crearToken(usuarioId: string, tipo: TipoToken): Promise<string> {
  const t = nuevoToken(tipo, Date.now());
  await comoSistema(async (tx) => {
    // Un enlace nuevo anula los anteriores del mismo tipo.
    await tx.tokenAcceso.updateMany({ where: { usuarioId, tipo, usadoEn: null }, data: { usadoEn: new Date() } });
    await tx.tokenAcceso.create({ data: { usuarioId, tipo, hash: t.hash, venceEn: t.venceEn } });
  });
  return t.token;
}

/**
 * Pide un enlace para cambiar la clave. Siempre responde lo mismo, exista o no
 * el correo: no se le confirma a nadie qué correos tienen cuenta.
 */
export async function pedirRecuperacion(emailCrudo: string): Promise<{ error?: string; ok?: string }> {
  const email = emailCrudo.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: 'Revisa el correo: parece incompleto.' };
  const ok = { ok: 'Si ese correo tiene cuenta, te enviamos un enlace para crear una contraseña nueva. Vence en una hora.' };
  const ahora = Date.now();
  if (!porIp.permitir(await ipDelPedido(), ahora)) return { error: 'Demasiados intentos. Espera unos minutos.' };
  if (!porCorreo.permitir(email, ahora)) return ok;

  const u = await comoSistema((tx) => tx.usuario.findUnique({ where: { email }, select: { id: true, nombre: true, activo: true } }));
  if (!u?.activo) return ok;
  const token = await crearToken(u.id, 'CLAVE');
  await enviarCorreoSistema({
    para: email,
    asunto: 'Crea una contraseña nueva para olú',
    texto:
      `Hola, ${u.nombre.split(' ')[0]}:\n\n` +
      `Alguien (ojalá tú) pidió cambiar la contraseña de tu cuenta de olú. Para crear una nueva, abre este enlace:\n\n` +
      `${await urlBase()}/recuperar/${token}\n\n` +
      `El enlace sirve una sola vez y vence en una hora. Si no lo pediste, ignora este correo: tu contraseña no cambia.\n`,
  });
  return ok;
}

async function buscarToken(token: string, tipo: TipoToken) {
  if (!pareceToken(token)) return null;
  const t = await comoSistema((tx) =>
    tx.tokenAcceso.findUnique({
      where: { hash: hashToken(token) },
      select: { id: true, tipo: true, venceEn: true, usadoEn: true, usuario: { select: { id: true, email: true, nombre: true, activo: true } } },
    }),
  );
  if (!t || t.tipo !== tipo || !t.usuario.activo || !tokenVigente(t, Date.now())) return null;
  return t;
}

/** Para mostrar el formulario: ¿el enlace sigue sirviendo? */
export async function enlaceDeClave(token: string): Promise<{ email: string } | null> {
  const t = await buscarToken(token, 'CLAVE');
  return t ? { email: t.usuario.email } : null;
}

export async function cambiarClaveConEnlace(token: string, clave: string, repetida: string): Promise<{ error?: string; ok?: true }> {
  const t = await buscarToken(token, 'CLAVE');
  if (!t) return { error: 'El enlace ya no sirve: venció o ya se usó. Pide uno nuevo.' };
  const malo = revisarClave(clave, repetida, t.usuario.email);
  if (malo) return { error: malo };
  const hash = await bcrypt.hash(clave, 10);
  return comoSistema(async (tx) => {
    // Se marca usado solo si nadie lo usó entre tanto.
    const usado = await tx.tokenAcceso.updateMany({ where: { id: t.id, usadoEn: null }, data: { usadoEn: new Date() } });
    if (usado.count !== 1) return { error: 'El enlace ya se usó. Pide uno nuevo.' };
    const ahora = new Date();
    const u = await tx.usuario.findUniqueOrThrow({ where: { id: t.usuario.id }, select: { correoVerificadoEn: true } });
    await tx.usuario.update({
      where: { id: t.usuario.id },
      // Cierra las sesiones abiertas. Abrir el enlace prueba que el correo es suyo.
      data: { passwordHash: hash, claveCambiadaEn: ahora, correoVerificadoEn: u.correoVerificadoEn ?? ahora },
    });
    await tx.tokenAcceso.updateMany({ where: { usuarioId: t.usuario.id, tipo: 'CLAVE', usadoEn: null }, data: { usadoEn: ahora } });
    return { ok: true as const };
  });
}

// --- Confirmar el correo --------------------------------------------------------

export async function enviarVerificacion(usuarioId: string): Promise<void> {
  const u = await comoSistema((tx) => tx.usuario.findUnique({ where: { id: usuarioId }, select: { email: true, nombre: true, correoVerificadoEn: true } }));
  if (!u || u.correoVerificadoEn) return;
  const token = await crearToken(usuarioId, 'VERIFICAR');
  await enviarCorreoSistema({
    para: u.email,
    asunto: 'Confirma tu correo en olú',
    texto:
      `Hola, ${u.nombre.split(' ')[0]}:\n\n` +
      `Para confirmar que este correo es tuyo y terminar de activar tu cuenta de olú, abre este enlace:\n\n` +
      `${await urlBase()}/verificar/${token}\n\n` +
      `Vence en 7 días. Si no tienes una cuenta en olú, ignora este correo.\n`,
  });
}

/** Reenvío desde el aviso del panel, con freno para no inundar el buzón. */
export async function reenviarVerificacion(usuarioId: string): Promise<{ error?: string; ok?: string }> {
  if (!porCorreo.permitir(`verificar:${usuarioId}`, Date.now())) return { error: 'Ya te enviamos varios. Revisa tu correo (y la carpeta de spam).' };
  await enviarVerificacion(usuarioId);
  return { ok: 'Te enviamos el enlace otra vez.' };
}

export async function verificarCorreo(token: string): Promise<boolean> {
  const t = await buscarToken(token, 'VERIFICAR');
  if (!t) return false;
  await comoSistema(async (tx) => {
    const ahora = new Date();
    await tx.tokenAcceso.update({ where: { id: t.id }, data: { usadoEn: ahora } });
    await tx.usuario.updateMany({ where: { id: t.usuario.id, correoVerificadoEn: null }, data: { correoVerificadoEn: ahora } });
  });
  return true;
}
