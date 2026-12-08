import { redirect } from 'next/navigation';
import { exigirContexto, puede } from '@/lib/contexto.ts';

export default async function Configuracion() {
  const ctx = await exigirContexto();
  redirect(puede(ctx, 'CONFIGURAR') ? '/configuracion/campos' : '/configuracion/usuarios');
}
