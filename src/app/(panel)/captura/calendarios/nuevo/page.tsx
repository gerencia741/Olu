import Link from 'next/link';
import { exigirPermiso } from '@/lib/contexto.ts';
import { personasActivas } from '@/lib/datos/agenda.ts';
import { HORARIO_OFICINA } from '@/nucleo/agenda.ts';
import { FormularioCalendario } from '../FormularioCalendario.tsx';

export const dynamic = 'force-dynamic';

export default async function NuevoCalendario() {
  const ctx = await exigirPermiso('CONFIGURAR');
  const personas = await personasActivas(ctx);
  return (
    <>
      <p className="miga">
        <Link href="/captura/calendarios">← Calendarios</Link>
      </p>
      <h2>Nuevo calendario de reserva</h2>
      <FormularioCalendario
        id={null}
        personas={personas}
        c={{
          nombre: '',
          slug: '',
          descripcion: null,
          lugar: null,
          duracionMin: 30,
          margenMin: 0,
          avisoHoras: 2,
          diasAdelante: 30,
          personas: [ctx.membresiaId],
          horario: HORARIO_OFICINA,
          activo: true,
        }}
      />
    </>
  );
}
