'use client';
import { useState } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import { TIPOS_CANAL, type TipoCanal } from '@/canales/comun.ts';
import type { VistaCanal } from '@/lib/datos/canales.ts';

/** Alta y edición de un canal. Los secretos nunca se rellenan: en blanco = se conservan. */
export function FormularioCanal({
  canal,
  responsables,
  accion,
}: {
  canal?: VistaCanal;
  responsables: { id: string; nombre: string }[];
  accion: (p: Estado, d: FormData) => Promise<Estado>;
}) {
  const [tipo, setTipo] = useState<TipoCanal>(canal?.tipo ?? 'WHATSAPP');
  const p = canal ? `canal-${canal.id}` : 'nuevo';
  const guardado = Boolean(canal?.tieneCredenciales);
  const secreto = guardado ? 'Guardado. Déjalo en blanco para no cambiarlo.' : undefined;

  return (
    <Formulario accion={accion} boton={canal ? 'Guardar canal' : 'Crear canal'} limpiarAlGuardar={!canal}>
      {!canal && (
        <div className="campo">
          <label htmlFor={`${p}-tipo`}>Tipo</label>
          <select id={`${p}-tipo`} name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoCanal)}>
            {(Object.keys(TIPOS_CANAL) as TipoCanal[]).map((t) => (
              <option key={t} value={t}>
                {TIPOS_CANAL[t]}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="pareja">
        <div className="campo">
          <label htmlFor={`${p}-nombre`}>Nombre</label>
          <input
            id={`${p}-nombre`}
            name="nombre"
            required
            defaultValue={canal?.nombre}
            placeholder={
              tipo === 'CORREO'
                ? 'Ventas (correo)'
                : tipo === 'WHATSAPP'
                  ? 'WhatsApp ventas'
                  : tipo === 'MESSENGER'
                    ? 'Página de Facebook'
                    : tipo === 'INSTAGRAM'
                      ? 'Instagram de la tienda'
                      : 'Pruebas'
            }
          />
        </div>
        <div className="campo">
          <label htmlFor={`${p}-responsableId`}>Contactos nuevos para</label>
          <select id={`${p}-responsableId`} name="responsableId" defaultValue={canal?.responsableId ?? ''}>
            <option value="">Sin responsable (los ve gerencia)</option>
            {responsables.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nombre}
              </option>
            ))}
          </select>
        </div>
      </div>

      {tipo === 'WHATSAPP' && (
        <>
          <div className="campo">
            <label htmlFor={`${p}-identificador`}>Identificador del número (Phone number ID)</label>
            <input id={`${p}-identificador`} name="identificador" required inputMode="numeric" defaultValue={canal?.identificador} />
            <span className="ayuda">En Meta for Developers → WhatsApp → Configuración de la API.</span>
          </div>
          <div className="pareja">
            <div className="campo">
              <label htmlFor={`${p}-token`}>Token de acceso permanente</label>
              <input id={`${p}-token`} name="token" type="password" autoComplete="off" required={!guardado} />
              {secreto && <span className="ayuda">{secreto}</span>}
            </div>
            <div className="campo">
              <label htmlFor={`${p}-appSecret`}>App Secret</label>
              <input id={`${p}-appSecret`} name="appSecret" type="password" autoComplete="off" required={!guardado} />
              {secreto && <span className="ayuda">{secreto}</span>}
            </div>
          </div>
        </>
      )}

      {(tipo === 'MESSENGER' || tipo === 'INSTAGRAM') && (
        <>
          <div className="campo">
            <label htmlFor={`${p}-identificador`}>
              {tipo === 'MESSENGER' ? 'Id de la página de Facebook' : 'Id de la cuenta profesional de Instagram'}
            </label>
            <input id={`${p}-identificador`} name="identificador" required inputMode="numeric" defaultValue={canal?.identificador} />
            <span className="ayuda">
              {tipo === 'MESSENGER'
                ? 'En tu página → Información → Transparencia de la página, o en Meta Business Suite → Configuración.'
                : 'La cuenta de Instagram tiene que ser profesional y estar conectada a una página de Facebook. El id aparece en Meta for Developers → Instagram → Configuración de la API.'}
            </span>
          </div>
          <div className="pareja">
            <div className="campo">
              <label htmlFor={`${p}-token`}>Token de acceso de la página</label>
              <input id={`${p}-token`} name="token" type="password" autoComplete="off" required={!guardado} />
              <span className="ayuda">
                {secreto ??
                  `De larga duración, con el permiso ${tipo === 'MESSENGER' ? 'pages_messaging' : 'instagram_manage_messages'}. Al guardarlo, olú lo prueba con Meta.`}
              </span>
            </div>
            <div className="campo">
              <label htmlFor={`${p}-appSecret`}>App Secret</label>
              <input id={`${p}-appSecret`} name="appSecret" type="password" autoComplete="off" required={!guardado} />
              {secreto && <span className="ayuda">{secreto}</span>}
            </div>
          </div>
          <label className="casilla-texto">
            <input type="checkbox" name="agenteHumano" defaultChecked={canal?.agenteHumano} /> Mi app de Meta tiene aprobado el permiso
            «Human Agent»: el equipo puede responder hasta 7 días después del último mensaje del cliente (si no, solo 24 h).
          </label>
        </>
      )}

      {tipo === 'CORREO' && (
        <>
          <div className="pareja">
            <div className="campo">
              <label htmlFor={`${p}-identificador`}>Dirección del buzón</label>
              <input id={`${p}-identificador`} name="identificador" type="email" required defaultValue={canal?.identificador} />
            </div>
            <div className="campo">
              <label htmlFor={`${p}-usuario`}>Usuario</label>
              <input id={`${p}-usuario`} name="usuario" defaultValue={canal?.servidor?.usuario} placeholder="Igual que la dirección" />
            </div>
          </div>
          <div className="pareja">
            <div className="campo">
              <label htmlFor={`${p}-smtpHost`}>Servidor de salida (SMTP)</label>
              <input id={`${p}-smtpHost`} name="smtpHost" required defaultValue={canal?.servidor?.smtpHost} placeholder="smtp.gmail.com" />
            </div>
            <div className="campo">
              <label htmlFor={`${p}-smtpPuerto`}>Puerto SMTP</label>
              <input id={`${p}-smtpPuerto`} name="smtpPuerto" inputMode="numeric" defaultValue={canal?.servidor?.smtpPuerto ?? 465} />
            </div>
          </div>
          <div className="pareja">
            <div className="campo">
              <label htmlFor={`${p}-imapHost`}>Servidor de entrada (IMAP)</label>
              <input id={`${p}-imapHost`} name="imapHost" required defaultValue={canal?.servidor?.imapHost} placeholder="imap.gmail.com" />
            </div>
            <div className="campo">
              <label htmlFor={`${p}-imapPuerto`}>Puerto IMAP</label>
              <input id={`${p}-imapPuerto`} name="imapPuerto" inputMode="numeric" defaultValue={canal?.servidor?.imapPuerto ?? 993} />
            </div>
          </div>
          <div className="campo">
            <label htmlFor={`${p}-clave`}>Clave</label>
            <input id={`${p}-clave`} name="clave" type="password" autoComplete="off" required={!guardado} />
            <span className="ayuda">{secreto ?? 'Con Gmail o Microsoft 365, usa una clave de aplicación.'}</span>
          </div>
        </>
      )}

      {tipo === 'PRUEBA' && (
        <p className="tenue">
          No sale a ningún lado: sirve para probar la bandeja y simular mensajes de clientes antes de conectar WhatsApp o correo.
        </p>
      )}
    </Formulario>
  );
}
