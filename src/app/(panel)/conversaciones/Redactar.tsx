'use client';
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
}: {
  accion: (previo: Estado, datos: FormData) => Promise<Estado>;
  tipo: TipoCanal;
  soloPlantilla: boolean;
  asuntoSugerido?: string | null;
  boton?: string;
}) {
  return (
    <Formulario accion={accion} boton={boton} className="formulario redactar" limpiarAlGuardar>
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
