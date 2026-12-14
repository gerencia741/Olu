import 'server-only';
import { comoEmpresa, comoSistema } from '../db.ts';
import { registrarEvento } from './actividades.ts';
import { emitir } from './automatizaciones.ts';
import { urlPublica } from './cobros.ts';
import { enviarCorreoSistema } from '../correo-sistema.ts';
import { agenteCorto, huellaContrato, LIMITES, numeroContrato, revisarFirma, sePuedeFirmar } from '@/contratos/reglas.ts';

// Lo que ve y hace el cliente en /firmar/<token>, sin iniciar sesión. El token
// (24 bytes al azar) es la única llave.

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;

async function buscar(token: string) {
  if (!TOKEN.test(token)) return null;
  return comoSistema((tx) => tx.contrato.findUnique({ where: { token }, select: { id: true, empresaId: true } }));
}

/** Lee el contrato; si es una visita del cliente, cuenta la vista. */
export async function leerContratoPublico(token: string, contarVista: boolean) {
  const ref = await buscar(token);
  if (!ref) return null;
  return comoEmpresa(ref.empresaId, async (tx) => {
    const c = await tx.contrato.findUnique({
      where: { id: ref.id },
      include: { empresa: { select: { nombre: true, zonaHoraria: true } }, contacto: { select: { nombres: true, apellidos: true } } },
    });
    if (!c || c.estado === 'BORRADOR') return null;
    if (contarVista && c.estado === 'ENVIADO') {
      await tx.contrato.update({ where: { id: c.id }, data: { vistas: { increment: 1 }, ...(c.vistoEn ? {} : { vistoEn: new Date() }) } });
    }
    return {
      numero: numeroContrato(c.numero),
      estado: c.estado,
      titulo: c.titulo,
      cuerpo: c.cuerpo,
      empresa: c.empresa.nombre,
      zona: c.empresa.zonaHoraria,
      cliente: `${c.contacto.nombres} ${c.contacto.apellidos}`.trim(),
      enviadoEn: c.enviadoEn,
      venceEn: c.venceEn,
      huella: c.huella,
      puedeFirmar: sePuedeFirmar(c.estado, c.venceEn, new Date()),
      vencido: c.estado === 'ENVIADO' && !!c.venceEn && c.venceEn.getTime() <= Date.now(),
      firma: c.firmadoEn ? { nombre: c.firmaNombre ?? '', imagen: c.firmaImagen, fecha: c.firmadoEn, ip: c.firmaIp } : null,
    };
  });
}

export type ContratoPublico = NonNullable<Awaited<ReturnType<typeof leerContratoPublico>>>;

/** Avisa por correo a quien hizo el contrato (si hay correo del sistema). */
async function avisarAutor(empresaId: string, contratoId: string, asunto: string, cuerpo: string) {
  try {
    const autor = await comoEmpresa(empresaId, (tx) =>
      tx.contrato.findUnique({ where: { id: contratoId }, select: { autor: { select: { activo: true, usuario: { select: { email: true } } } } } }),
    );
    const para = autor?.autor?.activo ? autor.autor.usuario.email : null;
    if (para) await enviarCorreoSistema({ para, asunto, texto: `${cuerpo}\n\nVer el contrato: ${urlPublica()}/contratos/${contratoId}` });
  } catch (e) {
    console.error('[contratos] no se pudo avisar al autor', e);
  }
}

export type ResultadoFirma = { ok: true } | { ok: false; error: string };

export async function firmarContrato(
  token: string,
  f: { nombre: string; imagen: string; acepto: boolean; ip: string; agente: string | null },
): Promise<ResultadoFirma> {
  const nombre = f.nombre.replace(/\s+/g, ' ').trim().slice(0, LIMITES.nombre);
  if (nombre.length < 3) return { ok: false, error: 'Escribe tu nombre completo.' };
  if (!f.acepto) return { ok: false, error: 'Marca la casilla para confirmar que leíste y aceptas el contrato.' };
  const firma = revisarFirma(f.imagen);
  if (!firma.ok) return firma;
  const ref = await buscar(token);
  if (!ref) return { ok: false, error: 'Este contrato no existe.' };
  const r = await comoEmpresa(ref.empresaId, async (tx) => {
    await tx.$executeRaw`SELECT 1 FROM "Contrato" WHERE "id" = ${ref.id} FOR UPDATE`;
    const c = await tx.contrato.findUnique({ where: { id: ref.id } });
    if (!c || !sePuedeFirmar(c.estado, c.venceEn, new Date())) return null;
    // El texto no se toca después de mandarlo; si no cuadra, algo anda mal y no se firma.
    if (c.huella !== huellaContrato(c.titulo, c.cuerpo)) return 'alterado' as const;
    await tx.contrato.update({
      where: { id: c.id },
      data: { estado: 'FIRMADO', firmadoEn: new Date(), firmaNombre: nombre, firmaImagen: firma.imagen, firmaIp: f.ip.slice(0, 80), firmaAgente: agenteCorto(f.agente) },
    });
    await registrarEvento({ empresaId: c.empresaId, membresiaId: null }, tx, {
      contactoId: c.contactoId,
      oportunidadId: c.oportunidadId,
      titulo: `${nombre} firmó el contrato ${numeroContrato(c.numero)}: ${c.titulo}`,
    });
    return c;
  });
  if (r === 'alterado') return { ok: false, error: 'No se puede firmar: el texto no coincide con el que se envió. Pide un enlace nuevo.' };
  if (!r) return { ok: false, error: 'Este contrato ya no se puede firmar.' };
  try {
    await emitir(r.empresaId, [{ tipo: 'CONTRATO_FIRMADO', contactoId: r.contactoId, contratoId: r.id, ...(r.oportunidadId ? { oportunidadId: r.oportunidadId } : {}) }]);
  } catch (e) {
    console.error('[contratos] automatizaciones', e);
  }
  await avisarAutor(r.empresaId, r.id, `${nombre} firmó ${numeroContrato(r.numero)}`, `${nombre} firmó el contrato «${r.titulo}» (${numeroContrato(r.numero)}).`);
  return { ok: true };
}

export async function rechazarContrato(token: string, motivo: string): Promise<boolean> {
  const ref = await buscar(token);
  if (!ref) return false;
  const texto = motivo.trim().slice(0, LIMITES.motivo) || null;
  const r = await comoEmpresa(ref.empresaId, async (tx) => {
    const c = await tx.contrato.findUnique({ where: { id: ref.id } });
    if (!c || !sePuedeFirmar(c.estado, c.venceEn, new Date())) return null;
    const hecho = await tx.contrato.updateMany({ where: { id: c.id, estado: 'ENVIADO' }, data: { estado: 'RECHAZADO', rechazadoEn: new Date(), motivoRechazo: texto } });
    if (!hecho.count) return null;
    await registrarEvento({ empresaId: c.empresaId, membresiaId: null }, tx, {
      contactoId: c.contactoId,
      oportunidadId: c.oportunidadId,
      titulo: `El cliente no firmó el contrato ${numeroContrato(c.numero)}`,
      detalle: texto,
    });
    return c;
  });
  if (!r) return false;
  await avisarAutor(r.empresaId, r.id, `No firmaron ${numeroContrato(r.numero)}`, `El cliente no firmó el contrato «${r.titulo}» (${numeroContrato(r.numero)}).${texto ? `\n\nMotivo: ${texto}` : ''}`);
  return true;
}
