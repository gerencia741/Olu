'use client';
import { useState } from 'react';
import { FRECUENCIAS, MENSAJE_PREDETERMINADO, VARIABLES } from '@/cobros/recurrentes.ts';

export interface InicialRecurrente {
  frecuencia: string;
  diaInicio: string;
  cuotas: string;
  diasParaPagar: string;
  canalId: string;
  mensaje: string;
  plantilla: string;
  cobroAutomatico: boolean;
}

/** Lo propio de un cobro recurrente: cada cuánto, desde cuándo, cómo se avisa y si se cobra a la tarjeta. */
export function CamposRecurrente({
  inicial,
  canales,
  conStripe,
  yaEmpezo,
  hoy,
}: {
  inicial: InicialRecurrente;
  canales: { id: string; nombre: string; tipo: string }[];
  conStripe: boolean;
  yaEmpezo: boolean;
  hoy: string;
}) {
  const [canalId, setCanalId] = useState(inicial.canalId);
  const canal = canales.find((c) => c.id === canalId);
  return (
    <fieldset className="lineas">
      <legend>Cada cuánto</legend>
      <div className="pareja tres">
        <div className="campo">
          <label htmlFor="r-frecuencia">Se cobra</label>
          <select id="r-frecuencia" name="frecuencia" defaultValue={inicial.frecuencia}>
            {Object.entries(FRECUENCIAS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="r-inicio">Primer cobro</label>
          <input id="r-inicio" name="diaInicio" type="date" required min={yaEmpezo ? undefined : hoy} defaultValue={inicial.diaInicio} disabled={yaEmpezo} />
          {yaEmpezo && <input type="hidden" name="diaInicio" value={inicial.diaInicio} />}
          <span className="ayuda">{yaEmpezo ? 'Ya salió el primero: el día no cambia.' : 'Marca el día de los siguientes. Sale a las 8:00.'}</span>
        </div>
        <div className="campo">
          <label htmlFor="r-cuotas">Cuántos cobros</label>
          <input id="r-cuotas" name="cuotas" type="number" min={1} max={600} defaultValue={inicial.cuotas} placeholder="Hasta que lo canceles" />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="r-dias">Días para pagar cada uno</label>
        <input id="r-dias" name="diasParaPagar" type="number" min={0} max={90} defaultValue={inicial.diasParaPagar} className="corto" />
        <span className="ayuda">Pasado ese plazo, el cobro cuenta como vencido: se le recuerda al cliente y corre el disparador «un cobro vence sin pagarse».</span>
      </div>

      <div className="campo">
        <label htmlFor="r-canal">Mandar el enlace por</label>
        <select id="r-canal" name="canalId" value={canalId} onChange={(e) => setCanalId(e.target.value)}>
          <option value="">No mandar (lo mando yo o se cobra a la tarjeta)</option>
          {canales.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>
      {canalId && (
        <>
          <div className="campo">
            <label htmlFor="r-mensaje">Mensaje</label>
            <textarea id="r-mensaje" name="mensaje" rows={3} maxLength={1500} defaultValue={inicial.mensaje || MENSAJE_PREDETERMINADO} />
            <span className="ayuda">Puedes usar {VARIABLES.map((v) => `{${v}}`).join(', ')}. Tiene que llevar {'{enlace}'}.</span>
          </div>
          {canal?.tipo === 'WHATSAPP' && (
            <div className="campo">
              <label htmlFor="r-plantilla">Plantilla de WhatsApp (si pasaron 24 h desde que escribió el cliente)</label>
              <input id="r-plantilla" name="plantilla" defaultValue={inicial.plantilla} placeholder="aviso_de_cobro" pattern="[a-z0-9_]*" />
              <span className="ayuda">Aprobada en Meta, con {'{{1}}'} el nombre, {'{{2}}'} el monto y {'{{3}}'} el enlace.</span>
            </div>
          )}
        </>
      )}

      <label className="casilla-texto">
        <input type="checkbox" name="cobroAutomatico" defaultChecked={inicial.cobroAutomatico} disabled={!conStripe} /> Cobrar solo a la tarjeta: cuando
        el cliente pague el primero con tarjeta, queda guardada (con su autorización) y los siguientes se cargan solos.
        {!conStripe && <span className="tenue"> Necesita Stripe en Configuración → Cobros.</span>}
      </label>
    </fieldset>
  );
}
