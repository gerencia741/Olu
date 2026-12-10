// Descarga de contactos en CSV, con el mismo filtro de la lista.
// Solo con el permiso de exportar; queda en la auditoría.

import { cargarContexto } from '@/lib/contexto.ts';
import { exportarContactos } from '@/lib/datos/listas.ts';
import { filtroDesdeParams } from '@/contactos/filtros.ts';

export const dynamic = 'force-dynamic';

export async function GET(pedido: Request) {
  const ctx = await cargarContexto();
  if (ctx.suscripcion.bloqueada) return new Response('Cuenta bloqueada', { status: 403 });
  const url = new URL(pedido.url);
  const params: Record<string, string | string[]> = {};
  for (const k of new Set(url.searchParams.keys())) {
    const v = url.searchParams.getAll(k);
    params[k] = v.length > 1 ? v : v[0];
  }
  // Excel en español separa con punto y coma; ?sep=coma para otros programas.
  const separador = url.searchParams.get('sep') === 'coma' ? ',' : ';';
  const r = await exportarContactos(ctx, filtroDesdeParams(params), separador);
  if (!r) return new Response('No tienes permiso para exportar contactos.', { status: 403 });
  const fecha = new Date().toISOString().slice(0, 10);
  return new Response(r.csv, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="contactos-${fecha}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
