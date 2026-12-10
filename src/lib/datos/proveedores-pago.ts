import 'server-only';
import { comoEmpresa } from '../db.ts';
import { enEmpresa, exigirPermiso, type Contexto } from '../contexto.ts';
import { auditar, texto } from './comun.ts';
import { cifrar, descifrar } from '@/canales/cifrado.ts';
import { claveStripeValida, modoPruebaStripe, ocultar, type CredencialesPayphone, type CredencialesStripe } from '@/cobros/reglas.ts';
import { probarStripe } from '../pasarelas.ts';
import type { Estado } from '@/componentes/Formulario.tsx';

// Con qué cobra cada empresa a sus clientes. Las claves se guardan cifradas y
// nunca vuelven a la pantalla completas.

export type TipoProveedor = 'STRIPE' | 'PAYPHONE' | 'TRANSFERENCIA';
export const TIPOS_PROVEEDOR: TipoProveedor[] = ['STRIPE', 'PAYPHONE', 'TRANSFERENCIA'];

export async function verProveedores(ctx: Contexto) {
  return enEmpresa(ctx, async (tx) => {
    const filas = await tx.proveedorPago.findMany();
    const de = (t: TipoProveedor) => filas.find((f) => f.tipo === t);
    const stripe = de('STRIPE');
    const payphone = de('PAYPHONE');
    const transf = de('TRANSFERENCIA');
    const cs = stripe?.credenciales ? descifrar<CredencialesStripe>(stripe.credenciales) : null;
    const cp = payphone?.credenciales ? descifrar<CredencialesPayphone>(payphone.credenciales) : null;
    return {
      STRIPE: stripe && cs ? { activo: stripe.activo, clave: ocultar(cs.claveSecreta), prueba: modoPruebaStripe(cs.claveSecreta) } : null,
      PAYPHONE: payphone && cp ? { activo: payphone.activo, token: ocultar(cp.token), storeId: cp.storeId } : null,
      TRANSFERENCIA: transf ? { activo: transf.activo, instrucciones: transf.instrucciones } : null,
    };
  });
}

/** Lo que la página pública necesita para ofrecer cada forma de pago. */
export async function proveedoresActivos(empresaId: string) {
  return comoEmpresa(empresaId, async (tx) => {
    const filas = await tx.proveedorPago.findMany({ where: { activo: true } });
    const de = (t: TipoProveedor) => filas.find((f) => f.tipo === t);
    const s = de('STRIPE');
    const p = de('PAYPHONE');
    const t = de('TRANSFERENCIA');
    return {
      stripe: s?.credenciales ? descifrar<CredencialesStripe>(s.credenciales) : null,
      payphone: p?.credenciales ? descifrar<CredencialesPayphone>(p.credenciales) : null,
      transferencia: t?.instrucciones.trim() ? t.instrucciones : null,
    };
  });
}

export async function guardarProveedor(tipo: TipoProveedor, datos: FormData): Promise<Estado> {
  const ctx = await exigirPermiso('CONFIGURAR');
  let credenciales: string | null = null;
  let instrucciones = '';
  if (tipo === 'STRIPE') {
    const clave = texto(datos, 'claveSecreta');
    if (!claveStripeValida(clave)) return { error: 'Pega la clave secreta (empieza con sk_ o rk_). La publicable (pk_) no sirve.' };
    const error = await probarStripe(clave);
    if (error) return { error: `Stripe no aceptó la clave: ${error}` };
    credenciales = cifrar({ claveSecreta: clave } satisfies CredencialesStripe);
  } else if (tipo === 'PAYPHONE') {
    const token = texto(datos, 'token');
    const storeId = texto(datos, 'storeId');
    if (token.length < 20) return { error: 'Pega el token de la aplicación WEB de PayPhone Developers.' };
    if (!/^[A-Za-z0-9-]{4,60}$/.test(storeId)) return { error: 'Revisa el Store ID.' };
    credenciales = cifrar({ token, storeId } satisfies CredencialesPayphone);
  } else {
    instrucciones = String(datos.get('instrucciones') ?? '').replace(/\r\n/g, '\n').trim().slice(0, 2000);
    if (!instrucciones) return { error: 'Escribe los datos de la cuenta: banco, tipo y número de cuenta, titular y su identificación.' };
  }
  await enEmpresa(ctx, async (tx) => {
    await tx.proveedorPago.upsert({
      where: { empresaId_tipo: { empresaId: ctx.empresaId, tipo } },
      create: { empresaId: ctx.empresaId, tipo, credenciales, instrucciones, activo: true },
      update: { credenciales, instrucciones, activo: true },
    });
    await auditar(ctx, tx, 'CONFIGURAR_COBRO', 'ProveedorPago', tipo);
  });
  return { ok: 'Guardado.' };
}

export async function activarProveedor(tipo: TipoProveedor, activo: boolean) {
  const ctx = await exigirPermiso('CONFIGURAR');
  await enEmpresa(ctx, (tx) => tx.proveedorPago.updateMany({ where: { tipo }, data: { activo } }));
}

export async function quitarProveedor(tipo: TipoProveedor) {
  const ctx = await exigirPermiso('CONFIGURAR');
  await enEmpresa(ctx, async (tx) => {
    await tx.proveedorPago.deleteMany({ where: { tipo } });
    await auditar(ctx, tx, 'QUITAR_COBRO', 'ProveedorPago', tipo);
  });
}
