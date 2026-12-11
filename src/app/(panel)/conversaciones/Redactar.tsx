'use client';
import { useRef, useState, useTransition } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import type { TipoCanal } from '@/canales/comun.ts';

/**
 * Caja para escribir. WhatsApp fuera de la ventana de 24 h solo admite una
 * plantilla aprobada en Meta; el correo lleva asunto.
 */
export function Redactar({
  accion,
  tipo,
  soloPlantilla,
  asuntoSugerido,
  boton = 'Enviar',
  sugerir,
}: {
  accion: (previo: Estado, datos: FormData) => Promise<Estado>;
  tipo: TipoCanal;
  soloPlantilla: boolean;
  asuntoSugerido?: string | null;
  boton?: string;
  /** Si la empresa tiene asistente de IA: pide una respuesta propuesta. */
  sugerir?: () => Promise<Estado & { texto?: string; aviso?: string }>;
}) {
  const caja = useRef<HTMLTextAreaElement>(null);
  const [pensando, empezar] = useTransition();
  const [nota, setNota] = useState<{ error?: string; texto?: string } | null>(null);
  const pedirSugerencia = () =>
    empezar(async () => {
      setNota(null);
      const r = await sugerir!();
      if (r.texto && caja.current) {
        caja.current.value = r.texto;
        caja.current.focus();
      }
      setNota(r.error ? { error: r.error } : { texto: [r.ok, r.aviso].filter(Boolean).join(' ') });
    });
  return (
    <Formulario accion={accion} boton={boton} className="formulario redactar" limpiarAlGuardar>
      {sugerir && !soloPlantilla && (
        <div className="fila-acciones sugerir-ia">
          <button type="button" className="secundario" onClick={pedirSugerencia} disabled={pensando}>
            {pensando ? 'Pensando…' : 'Sugerir respuesta con IA'}
          </button>
          {nota?.error && <span className="error">{nota.error}</span>}
          {nota?.texto && <span className="tenue">{nota.texto}</span>}
        </div>
      )}
      {tipo === 'CORREO' && (
        <div className="campo">
          <label htmlFor="asunto">Asunto</label>
          <input id="asunto" name="asunto" defaultValue={asuntoSugerido ?? ''} maxLength={200} />
        </div>
      )}
      {soloPlantilla ? (
        <>
          <p className="ayuda-plantilla">
            WhatsApp solo deja escribir libremente hasta 24 h después del último mensaje del cliente. Para escribirle
            ahora, usa una plantilla aprobada en tu cuenta de Meta.
          </p>
          <div className="pareja">
            <div className="campo">
              <label htmlFor="plantilla">Plantilla</label>
              <input id="plantilla" name="plantilla" required placeholder="Ej.: seguimiento_cliente" pattern="[a-z0-9_]+" />
            </div>
            <div className="campo">
              <label htmlFor="idioma">Idioma</label>
              <input id="idioma" name="idioma" defaultValue="es" required maxLength={10} />
            </div>
          </div>
        </>
      ) : (
        <div className="campo">
          <label htmlFor="mensaje" className="oculto">
            Mensaje
          </label>
          <textarea
            ref={caja}
            id="mensaje"
            name="mensaje"
            rows={tipo === 'CORREO' ? 6 : 3}
            required
            placeholder="Escribe un mensaje… (Ctrl + Enter para enviar)"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
          />
        </div>
      )}
    </Formulario>
  );
}
