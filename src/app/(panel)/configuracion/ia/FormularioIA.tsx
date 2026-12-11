'use client';
import { useActionState, useState } from 'react';
import type { Estado } from '@/componentes/Formulario.tsx';
import type { ConfigIA, RespuestaIA } from '@/ia/reglas.ts';

type Prueba = Estado & { respuesta?: RespuestaIA };

export function FormularioIA({
  config,
  criterios,
  canales,
  guardar,
  probar,
}: {
  config: ConfigIA;
  criterios: string;
  canales: { id: string; nombre: string; tipo: string; activo: boolean }[];
  guardar: (p: Estado, d: FormData) => Promise<Estado>;
  probar: (p: Prueba, d: FormData) => Promise<Prueba>;
}) {
  const [estado, enviar, guardando] = useActionState(guardar, {});
  const [prueba, enviarPrueba, probando] = useActionState(probar, {});
  const [modo, setModo] = useState(config.modo);

  return (
    <form className="formulario" action={enviar}>
      {estado.error && <p className="error">{estado.error}</p>}
      {estado.ok && <p className="aviso">{estado.ok}</p>}

      <section className="panel relleno">
        <label className="casilla-texto">
          <input type="checkbox" name="activo" defaultChecked={config.activo} /> <strong>Asistente de IA encendido</strong>
        </label>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="ia-nombre">Nombre con que se presenta</label>
            <input id="ia-nombre" name="nombre" defaultValue={config.nombre} maxLength={40} required />
          </div>
          <div className="campo">
            <label htmlFor="ia-max">Respuestas seguidas por conversación</label>
            <input id="ia-max" name="maxRespuestas" type="number" min={1} max={30} defaultValue={config.maxRespuestas} />
            <span className="ayuda">Después la pasa al equipo.</span>
          </div>
        </div>
        <fieldset className="lineas">
          <legend>Qué hace</legend>
          <label className="casilla-texto">
            <input type="radio" name="modo" value="SUGERIR" checked={modo === 'SUGERIR'} onChange={() => setModo('SUGERIR')} /> Solo sugiere: en cada
            conversación aparece «Sugerir respuesta con IA» y una persona revisa antes de enviar.
          </label>
          <label className="casilla-texto">
            <input type="radio" name="modo" value="AUTOMATICO" checked={modo === 'AUTOMATICO'} onChange={() => setModo('AUTOMATICO')} /> Responde sola a
            los clientes y pasa la conversación al equipo cuando hace falta (o cuando alguien del equipo escribe).
          </label>
        </fieldset>
        {modo === 'AUTOMATICO' && (
          <fieldset className="lineas">
            <legend>Responde sola en</legend>
            {canales.length === 0 && <p className="tenue">No hay canales todavía.</p>}
            {canales.map((c) => (
              <label key={c.id} className="casilla-texto">
                <input type="checkbox" name="canales" value={c.id} defaultChecked={config.canales.includes(c.id)} /> {c.nombre}
                {!c.activo && <span className="tenue"> (desactivado)</span>}
              </label>
            ))}
            <span className="ayuda">Sin marcar ninguno, responde en todos.</span>
          </fieldset>
        )}
      </section>

      <section className="panel relleno">
        <div className="campo">
          <label htmlFor="ia-conocimiento">Lo que sabe de tu negocio</label>
          <textarea
            id="ia-conocimiento"
            name="conocimiento"
            rows={12}
            maxLength={20000}
            defaultValue={config.conocimiento}
            placeholder={'Qué venden, precios, horarios, dirección, formas de pago, tiempos de entrega, preguntas frecuentes…\n\nLo que no esté aquí, la IA no lo inventa: lo pasa al equipo.'}
          />
        </div>
        <div className="campo">
          <label htmlFor="ia-instrucciones">Indicaciones (opcional)</label>
          <textarea
            id="ia-instrucciones"
            name="instrucciones"
            rows={4}
            maxLength={3000}
            defaultValue={config.instrucciones}
            placeholder={'Trata de «usted». Si preguntan por financiamiento, ofrece agendar una cita. Nunca des descuentos.'}
          />
        </div>
        <div className="campo">
          <label htmlFor="ia-etiquetas">Etiquetas que puede poner (opcional)</label>
          <textarea
            id="ia-etiquetas"
            name="etiquetas"
            rows={4}
            defaultValue={criterios}
            placeholder={'interesado: pregunta precios o pide una cotización\nprueba-de-manejo: quiere probar un vehículo'}
          />
          <span className="ayuda">Una por línea: «etiqueta: cuándo ponerla». Con ellas puedes disparar automatizaciones.</span>
        </div>
      </section>

      <div className="fila-acciones">
        <button type="submit" disabled={guardando}>
          {guardando ? 'Guardando…' : 'Guardar'}
        </button>
      </div>

      <section className="panel relleno">
        <h2>Probar</h2>
        <p className="nota">Escribe un mensaje como si fueras un cliente. Usa lo que está escrito arriba (aunque no lo hayas guardado) y no envía nada.</p>
        <div className="campo">
          <label htmlFor="ia-prueba" className="oculto">
            Mensaje de prueba
          </label>
          <textarea id="ia-prueba" name="prueba" rows={2} maxLength={2000} placeholder="Hola, ¿cuánto cuesta y abren el sábado?" />
        </div>
        <div className="fila-acciones">
          <button type="submit" className="secundario" formAction={enviarPrueba} disabled={probando}>
            {probando ? 'Pensando…' : 'Probar respuesta'}
          </button>
        </div>
        {prueba.error && <p className="error">{prueba.error}</p>}
        {prueba.respuesta && (
          <div>
            {prueba.respuesta.responder ? <p className="respuesta-ia">{prueba.respuesta.respuesta}</p> : <p className="tenue">No respondería: el mensaje no lo necesita.</p>}
            {prueba.respuesta.pasarAPersona && <p className="alerta-texto">Pasaría la conversación al equipo: {prueba.respuesta.motivo}</p>}
            {prueba.respuesta.etiquetas.length > 0 && <p className="tenue">Pondría: {prueba.respuesta.etiquetas.join(', ')}</p>}
          </div>
        )}
      </section>
    </form>
  );
}
