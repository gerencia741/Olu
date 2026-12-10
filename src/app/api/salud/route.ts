// Chequeo de salud para el proveedor de hosting (y para un monitor externo).
// No muestra nada sensible: solo si la base responde y si RLS se puede usar.

import { revisarBase } from '@/lib/db.ts';

export const dynamic = 'force-dynamic';

export async function GET() {
  const r = await revisarBase();
  const ok = r.base && r.rls;
  return Response.json({ ok, ...r }, { status: ok ? 200 : 503, headers: { 'Cache-Control': 'no-store' } });
}
