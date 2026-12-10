'use client';
import { useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';

export interface ValoresCampana {
  nombre: string;
  canalId: string;
  asunto: string;
  texto: string;
  plantilla: string;
  idioma: string;
  parametros: string[];
  plantillaCorreoId: string;
  segmento: { etiquetas: string[]; origen: string | null; responsableId: string | null; listaId: string | null };
}

export interface OpcionesEditor {
  canales: { id: string; nombre: string; tipo: string }[];
  listas: { id: string; nombre: string }[];
  etiquetas: string[];
  origenes: string[];
  responsables: { id: string; nombre: string }[];
  plantillasCorreo: { id: string; nombre: string; asunto: string }[];
}

const VARIABLES = '{{nombre}}, {{apellidos}}, {{nombre_completo}}, {{empresa}} y {{responsable}}';

export function Editor({
  inicial,
  opciones,
  accion,
}: {
  inicial: ValoresCampana;
  opciones: OpcionesEditor;
  accion: (p: Estado, d: FormData) => Promise<Estado>;
}) {
  const [canalId, setCanalId] = useState(inicial.canalId || opciones.canales[0]?.id || '');
  const tipo = opciones.canales.find((c) => c.id === canalId)?.tipo ?? '';
  const [plantillaCorreoId, setPlantillaCorreoId] = useState(inicial.plantillaCorreoId);
  const conDiseno = tipo === 'CORREO' && !!plantillaCorreoId;
  const elegida = opciones.plantillasCorreo.find((p) => p.id === plantillaCorreoId);

  if (!opciones.canales.length) {
    return (
      <p className="nota">
        Primero conecta un canal de correo o de WhatsApp en <a href="/configuracion/canales">Configuración → Canales</a>.
      </p>
    );
  }

  return (
    <Formulario accion={accion} boton="Guardar borrador">
      <div className="campo">
        <label htmlFor="c-nombre">Nombre de la campaña</label>
        <input id="c-nombre" name="nombre" defaultValue={inicial.nombre} required maxLength={120} placeholder="Promoción de diciembre" />
        <small>Solo lo ve tu equipo.</small>
      </div>

      <div className="campo">
        <label htmlFor="c-canal">Enviar por</label>
        <select id="c-canal" name="canalId" value={canalId} onChange={(e) => setCanalId(e.target.value)}>
          {opciones.canales.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>

      {tipo === 'WHATSAPP' ? (
        <fieldset className="lineas">
          <legend>Plantilla de WhatsApp</legend>
          <p className="nota">
            WhatsApp solo permite envíos masivos con una plantilla aprobada por Meta (de tipo marketing o utilidad). Créala en el
            administrador de WhatsApp de Meta y escribe aquí su nombre exacto.
          </p>
          <div className="campo">
            <label htmlFor="c-plantilla">Nombre de la plantilla</label>
            <input id="c-plantilla" name="plantilla" defaultValue={inicial.plantilla} placeholder="promo_diciembre" />
          </div>
          <div className="campo">
            <label htmlFor="c-idioma">Idioma</label>
            <input id="c-idioma" name="idioma" defaultValue={inicial.idioma || 'es'} placeholder="es" />
          </div>
          <div className="campo">
            <label htmlFor="c-parametros">Qué va en cada variable de la plantilla</label>
            <input id="c-parametros" name="parametros" defaultValue={inicial.parametros.join(', ')} placeholder="nombre, empresa" />
            <small>En orden: lo primero llena {'{{1}}'}, lo segundo {'{{2}}'}… Puedes usar nombre, apellidos, nombre_completo, empresa y responsable.</small>
          </div>
        </fieldset>
      ) : (
        <>
          {tipo === 'CORREO' && (
            <div className="campo">
              <label htmlFor="c-diseno">Cómo se ve</label>
              <select id="c-diseno" name="plantillaCorreoId" value={plantillaCorreoId} onChange={(e) => setPlantillaCorreoId(e.target.value)}>
                <option value="">Texto simple</option>
                {opciones.plantillasCorreo.map((p) => (
                  <option key={p.id} value={p.id}>
                    Con diseño: {p.nombre}
                  </option>
                ))}
              </select>
              <small>
                {elegida ? (
                  <>
                    Se envía el diseño tal como esté al confirmar. <a href={`/campanas/plantillas/${elegida.id}`}>Abrir el diseño</a>
                  </>
                ) : (
                  <>
                    Los correos con diseño se arman en <a href="/campanas/plantillas">Correos con diseño</a>.
                  </>
                )}
              </small>
            </div>
          )}
          {tipo === 'CORREO' && (
            <div className="campo">
              <label htmlFor="c-asunto">Asunto</label>
              <input id="c-asunto" name="asunto" defaultValue={inicial.asunto} maxLength={200} placeholder={elegida?.asunto || undefined} />
              {elegida?.asunto && <small>Si lo dejas vacío, se usa el del diseño.</small>}
            </div>
          )}
          <div className="campo" hidden={conDiseno}>
            <label htmlFor="c-texto">Mensaje</label>
            <textarea id="c-texto" name="texto" rows={10} defaultValue={inicial.texto} />
            <small>
              Puedes usar {VARIABLES}.{tipo === 'CORREO' && ' Al final se agrega solo un enlace para dejar de recibir correos.'}
            </small>
          </div>
          {conDiseno && <p className="nota">El enlace para dejar de recibir correos va solo al pie del diseño.</p>}
        </>
      )}

      <fieldset className="lineas">
        <legend>A quiénes</legend>
        <p className="nota">Sin filtros, llega a todos los contactos que puedes ver. Nunca a quienes pidieron no recibir campañas.</p>
        {opciones.listas.length > 0 && (
          <div className="campo">
            <label htmlFor="c-lista">Lista guardada</label>
            <select id="c-lista" name="listaId" defaultValue={inicial.segmento.listaId ?? ''}>
              <option value="">Ninguna</option>
              {opciones.listas.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.nombre}
                </option>
              ))}
            </select>
            <small>Se usa el filtro de la lista tal como esté al enviar. Los filtros de abajo se suman.</small>
          </div>
        )}
        {opciones.etiquetas.length > 0 && (
          <div className="campo">
            <span className="etiqueta-grupo">Con estas etiquetas (todas)</span>
            <div className="opciones-marca">
              {opciones.etiquetas.map((e) => (
                <label key={e} className="casilla-texto">
                  <input type="checkbox" name="etiquetas" value={e} defaultChecked={inicial.segmento.etiquetas.includes(e)} /> {e}
                </label>
              ))}
            </div>
          </div>
        )}
        <div className="campo">
          <label htmlFor="c-origen">Que llegaron por</label>
          <select id="c-origen" name="origen" defaultValue={inicial.segmento.origen ?? ''}>
            <option value="">Cualquier origen</option>
            {opciones.origenes.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </select>
        </div>
        <div className="campo">
          <label htmlFor="c-resp">A cargo de</label>
          <select id="c-resp" name="responsableId" defaultValue={inicial.segmento.responsableId ?? ''}>
            <option value="">Cualquier responsable</option>
            {opciones.responsables.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </div>
      </fieldset>
    </Formulario>
  );
}
