'use client';
import { useRef, useState, useTransition } from 'react';
import { registrar } from '../acciones.ts';
import type { Discrepancia } from '@/modulos/seguros/verificacion-pdf.ts';
import type { Prellenado } from '@/lib/datos/polizas.ts';

interface Opciones {
  productos: { id: string; nombre: string; modalidad: string; plazoAnios: number | null }[];
  contactos: { id: string; nombre: string; asesorId: string | null }[];
  asesores: { id: string; nombre: string }[];
  pre: Prellenado;
  hoy: string;
}

/**
 * Se envía a mano (no con action={}) para que React no vacíe el formulario:
 * si el PDF no coincide, el asesor corrige y vuelve a enviar sin tener que
 * adjuntar el archivo de nuevo.
 */
export function EmisionPoliza({ opciones, moneda }: { opciones: Opciones; moneda: string }) {
  const { productos, contactos, asesores, pre, hoy } = opciones;
  const ref = useRef<HTMLFormElement>(null);
  const [contactoId, setContactoId] = useState(pre.contactoId || (contactos.length ? '' : 'nuevo'));
  const [productoId, setProductoId] = useState(pre.productoId);
  const [asesorId, setAsesorId] = useState(pre.asesorId);
  const [error, setError] = useState('');
  const [diferencias, setDiferencias] = useState<Discrepancia[]>([]);
  const [pendiente, iniciar] = useTransition();

  const producto = productos.find((p) => p.id === productoId);
  const unico = producto?.modalidad === 'APORTE_UNICO';

  function enviar(forzar: boolean) {
    if (!ref.current || !ref.current.reportValidity()) return;
    const datos = new FormData(ref.current);
    if (forzar) datos.set('forzar', 'si');
    setError('');
    iniciar(async () => {
      const r = await registrar(datos);
      if ('error' in r) {
        setError(r.error);
        setDiferencias([]);
      } else {
        setDiferencias(r.diferencias);
      }
    });
  }

  return (
    <form
      ref={ref}
      className="formulario"
      onSubmit={(e) => {
        e.preventDefault();
        enviar(false);
      }}
      onChange={() => diferencias.length && setDiferencias([])}
    >
      {error && <p className="error">{error}</p>}
      <input type="hidden" name="oportunidadId" value={pre.oportunidadId} />

      <fieldset className="lineas">
        <legend>Cliente</legend>
        <div className="campo">
          <label htmlFor="contactoId">Cliente *</label>
          <select
            id="contactoId"
            name="contactoId"
            required
            value={contactoId}
            onChange={(e) => {
              setContactoId(e.target.value);
              // La póliza va, por defecto, al asesor que atiende al cliente.
              const elegido = contactos.find((c) => c.id === e.target.value);
              if (elegido?.asesorId) setAsesorId(elegido.asesorId);
            }}
          >
            <option value="" disabled>
              Elige…
            </option>
            <option value="nuevo">+ Cliente nuevo</option>
            {contactos.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nombre}
              </option>
            ))}
          </select>
        </div>
        {contactoId === 'nuevo' && (
          <>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="nombres">Nombres *</label>
                <input id="nombres" name="nombres" required maxLength={120} />
              </div>
              <div className="campo">
                <label htmlFor="apellidos">Apellidos</label>
                <input id="apellidos" name="apellidos" maxLength={120} />
              </div>
            </div>
            <div className="pareja">
              <div className="campo">
                <label htmlFor="email">Correo</label>
                <input id="email" name="email" type="email" maxLength={200} />
              </div>
              <div className="campo">
                <label htmlFor="telefono">Teléfono</label>
                <input id="telefono" name="telefono" maxLength={40} />
              </div>
            </div>
            <p className="ayuda">Si el correo o el teléfono ya están en el CRM, se usa ese contacto.</p>
          </>
        )}
      </fieldset>

      <fieldset className="lineas">
        <legend>Póliza</legend>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="numero">Número de póliza *</label>
            <input id="numero" name="numero" required minLength={3} maxLength={60} defaultValue={pre.numero} />
          </div>
          <div className="campo">
            <label htmlFor="fechaEmision">Fecha de emisión *</label>
            <input id="fechaEmision" name="fechaEmision" type="date" required max={hoy} />
          </div>
        </div>
        <div className="campo">
          <label htmlFor="productoId">Producto *</label>
          <select id="productoId" name="productoId" required value={productoId} onChange={(e) => setProductoId(e.target.value)}>
            <option value="" disabled>
              Elige…
            </option>
            {productos.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="prima">{unico ? 'Aporte único' : 'Prima de cada pago'} ({moneda}) *</label>
            <input id="prima" name="prima" type="number" step="0.01" min="0.01" required defaultValue={pre.prima} />
          </div>
          {unico ? (
            <div className="campo">
              <label>Frecuencia</label>
              <p className="tenue">Un solo aporte</p>
              <input type="hidden" name="frecuencia" value="ANUAL" />
            </div>
          ) : (
            <div className="campo">
              <label htmlFor="frecuencia">Frecuencia de pago *</label>
              <select id="frecuencia" name="frecuencia" defaultValue={pre.frecuencia}>
                <option value="MENSUAL">Mensual</option>
                <option value="TRIMESTRAL">Trimestral</option>
                <option value="SEMESTRAL">Semestral</option>
                <option value="ANUAL">Anual</option>
              </select>
            </div>
          )}
        </div>
        <div className="pareja">
          <div className="campo">
            <label htmlFor="asesorId">Asesor</label>
            <select id="asesorId" name="asesorId" value={asesorId} onChange={(e) => setAsesorId(e.target.value)}>
              {asesores.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.nombre}
                </option>
              ))}
            </select>
          </div>
          <div className="campo">
            <label htmlFor="pdf">PDF de emisión</label>
            <input id="pdf" name="pdf" type="file" accept="application/pdf,.pdf" />
            <span className="ayuda">Hasta 10 MB. Sin PDF la póliza queda sin verificar.</span>
          </div>
        </div>
        <div className="campo">
          <label htmlFor="observaciones">Observaciones</label>
          <textarea id="observaciones" name="observaciones" rows={2} maxLength={2000} />
        </div>
      </fieldset>

      {diferencias.length > 0 && (
        <div className="diferencias-pdf" role="alert">
          <strong>El PDF no coincide con lo que escribiste</strong>
          <table>
            <thead>
              <tr>
                <th>Dato</th>
                <th>Escribiste</th>
                <th>Dice el PDF</th>
              </tr>
            </thead>
            <tbody>
              {diferencias.map((d) => (
                <tr key={d.campo}>
                  <td>{d.campo}</td>
                  <td>{d.enFormulario}</td>
                  <td>{d.enPdf}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="tenue">Corrige los datos y vuelve a guardar, o guárdala igual: quedará marcada para revisión.</p>
          <button type="button" className="secundario" disabled={pendiente} onClick={() => enviar(true)}>
            Guardar igual
          </button>
        </div>
      )}

      <div className="fila-acciones">
        <button type="submit" disabled={pendiente}>
          {pendiente ? 'Guardando…' : 'Registrar póliza'}
        </button>
      </div>
    </form>
  );
}
