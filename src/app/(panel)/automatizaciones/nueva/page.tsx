import { redirect } from 'next/navigation';
import Link from 'next/link';
import { exigirPermiso, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { opcionesEditor } from '@/lib/datos/automatizaciones.ts';
import { RECETAS } from '@/automatizaciones/recetas.ts';
import type { Definicion } from '@/automatizaciones/reglas.ts';
import { Editor } from '../Editor.tsx';
import { guardar } from '../acciones.ts';

export const dynamic = 'force-dynamic';

export default async function NuevaAutomatizacion({ searchParams }: { searchParams: Promise<{ receta?: string }> }) {
  const ctx = await exigirPermiso('CONFIGURAR');
  if (!tieneAutomatizaciones(ctx)) redirect('/automatizaciones');
  const opciones = await opcionesEditor(ctx);
  const pedida = (await searchParams).receta;
  const receta = RECETAS.find((r) => r.clave === pedida);
  const inicial: Definicion = receta
    ? receta.crear({
        canalId: opciones.canales[0]?.id ?? '',
        etapaGanadaId: opciones.etapas.find((e) => e.tipo === 'GANADA')?.id ?? '',
      })
    : { nombre: '', disparador: 'CONTACTO_CREADO', filtro: {}, pasos: [], unaVezPorContacto: true };

  return (
    <>
      <p className="miga">
        <Link href="/automatizaciones">← Automatizaciones</Link>
      </p>
      <h1>{receta ? receta.titulo : 'Nueva automatización'}</h1>
      <p className="subtitulo">Se guarda pausada: actívala cuando la revises.</p>
      <Editor inicial={inicial} opciones={opciones} accion={guardar.bind(null, null)} />
    </>
  );
}
