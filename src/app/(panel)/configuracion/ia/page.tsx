import { exigirPermiso, tieneAutomatizaciones } from '@/lib/contexto.ts';
import { verConfigIA } from '@/lib/datos/ia.ts';
import { FormularioIA } from './FormularioIA.tsx';
import { guardar, probar } from './acciones.ts';

export const dynamic = 'force-dynamic';

export default async function ConfigIA() {
  const ctx = await exigirPermiso('CONFIGURAR');
  if (!tieneAutomatizaciones(ctx)) {
    return <p className="vacio panel relleno">El asistente de IA viene en los planes con automatizaciones (Profesional y Empresa).</p>;
  }
  const d = await verConfigIA(ctx);

  return (
    <>
      <p className="subtitulo">
        Un asistente que contesta a tus clientes por WhatsApp, Messenger, Instagram y correo con lo que le cuentes de tu negocio. No inventa
        precios ni promete nada que no esté escrito aquí: lo que no sabe, se lo pasa a tu equipo.
      </p>
      {!d.disponible && (
        <p className="alerta-texto panel relleno">La IA no está configurada en este servidor: falta la clave ANTHROPIC_API_KEY.</p>
      )}
      <p className="tenue">
        Uso de este mes: {d.uso.total.toLocaleString('es')} de {d.uso.tope.toLocaleString('es')}
        {d.uso.total > 0 &&
          ` (${[
            ['RESPUESTA', 'respuestas solas'],
            ['SUGERENCIA', 'sugerencias'],
            ['RESUMEN', 'resúmenes'],
            ['PRUEBA', 'pruebas'],
          ]
            .filter(([k]) => d.uso.porTipo[k])
            .map(([k, t]) => `${d.uso.porTipo[k]} ${t}`)
            .join(', ')})`}
        .
      </p>
      <FormularioIA config={d.config} criterios={d.criterios} canales={d.canales} guardar={guardar} probar={probar} />
    </>
  );
}
