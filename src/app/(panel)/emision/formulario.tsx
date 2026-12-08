'use client';
import { useActionState, useState } from 'react';
import { registrarEmision, type EstadoEmision } from './acciones.ts';

export interface ProductoOpcion {
  codigo: string;
  nombre: string;
  modalidad: string;
  plazoAnios: number | null;
}

const INICIAL: EstadoEmision = {};

const VALORES_INICIALES = {
  numeroPoliza: '',
  nombres: '',
  apellidos: '',
  documento: '',
  email: '',
  telefono: '',
  productoCodigo: '',
  prima: '',
  frecuencia: 'MENSUAL',
  fechaEmision: '',
  observaciones: '',
};

export function FormularioEmision({ productos }: { productos: ProductoOpcion[] }) {
  const [estado, accion, enviando] = useActionState(registrarEmision, INICIAL);
  // Controlados a proposito: React limpia el formulario despues de cada envio
  // y perderiamos lo tecleado cuando la verificacion devuelve diferencias.
  const [v, setV] = useState(VALORES_INICIALES);

  const cambiar =
    (campo: keyof typeof VALORES_INICIALES) =>
    (e: { target: { value: string } }) =>
      setV((previo) => ({ ...previo, [campo]: e.target.value }));

  const producto = productos.find((p) => p.codigo === v.productoCodigo);
  const aporteUnico = producto?.modalidad === 'APORTE_UNICO';
  const hayDiferencias = (estado.discrepancias?.length ?? 0) > 0;

  return (
    <form action={accion} className="formulario">
      {estado.error && <p className="error">{estado.error}</p>}

      {estado.pdfIlegible && (
        <p className="aviso">
          El PDF se guardó pero no se pudo leer, así que no se verificó nada. Revisa los datos a
          mano.
        </p>
      )}

      {hayDiferencias && (
        <div className="error">
          <strong>Lo que escribiste no coincide con el PDF:</strong>
          <table style={{ marginTop: 8, background: 'transparent' }}>
            <thead>
              <tr>
                <th>Campo</th>
                <th>Escribiste</th>
                <th>Dice el PDF</th>
              </tr>
            </thead>
            <tbody>
              {estado.discrepancias!.map((d) => (
                <tr key={d.campo}>
                  <td>{d.campo}</td>
                  <td>{d.enFormulario}</td>
                  <td>
                    <strong>{d.enPdf}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p style={{ marginBottom: 0 }}>
            Corrige los datos y vuelve a guardar. Si el equivocado es el PDF, puedes guardar de
            todos modos: queda registrado para gerencia.
          </p>
        </div>
      )}

      {estado.rutaPdfGuardada && (
        <input type="hidden" name="rutaPdfPrevia" value={estado.rutaPdfGuardada} />
      )}

      <h2 style={{ margin: 0 }}>Póliza</h2>

      <div className="campo">
        <label htmlFor="numeroPoliza">Número de póliza</label>
        <input
          id="numeroPoliza"
          name="numeroPoliza"
          required
          value={v.numeroPoliza}
          onChange={cambiar('numeroPoliza')}
          placeholder="T25W055418"
        />
      </div>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="productoCodigo">Producto</label>
          <select
            id="productoCodigo"
            name="productoCodigo"
            required
            value={v.productoCodigo}
            onChange={cambiar('productoCodigo')}
          >
            <option value="">Elige…</option>
            {productos.map((p) => (
              <option key={p.codigo} value={p.codigo}>
                {p.nombre}
              </option>
            ))}
          </select>
        </div>

        <div className="campo">
          <label htmlFor="fechaEmision">Fecha de emisión</label>
          <input
            id="fechaEmision"
            name="fechaEmision"
            type="date"
            required
            value={v.fechaEmision}
            onChange={cambiar('fechaEmision')}
          />
        </div>
      </div>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="prima">{aporteUnico ? 'Aporte único' : 'Prima por período'}</label>
          <input
            id="prima"
            name="prima"
            type="number"
            step="0.01"
            min="0.01"
            required
            value={v.prima}
            onChange={cambiar('prima')}
          />
          <span className="ayuda">
            {aporteUnico
              ? 'El monto total que entrega el cliente una sola vez.'
              : 'Lo que paga el cliente en cada cuota, no el total del año.'}
          </span>
        </div>

        <div className="campo">
          <label htmlFor="frecuencia">Frecuencia</label>
          <select
            id="frecuencia"
            name="frecuencia"
            value={aporteUnico ? 'ANUAL' : v.frecuencia}
            onChange={cambiar('frecuencia')}
            disabled={aporteUnico}
          >
            <option value="MENSUAL">Mensual</option>
            <option value="TRIMESTRAL">Trimestral</option>
            <option value="SEMESTRAL">Semestral</option>
            <option value="ANUAL">Anual</option>
          </select>
          {aporteUnico && <span className="ayuda">Aporte único: no aplica frecuencia.</span>}
        </div>
      </div>

      <h2 style={{ marginBottom: 0 }}>Cliente</h2>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="nombres">Nombres</label>
          <input
            id="nombres"
            name="nombres"
            required
            value={v.nombres}
            onChange={cambiar('nombres')}
          />
        </div>
        <div className="campo">
          <label htmlFor="apellidos">Apellidos</label>
          <input
            id="apellidos"
            name="apellidos"
            required
            value={v.apellidos}
            onChange={cambiar('apellidos')}
          />
        </div>
      </div>

      <div className="pareja">
        <div className="campo">
          <label htmlFor="documento">Cédula o pasaporte</label>
          <input
            id="documento"
            name="documento"
            required
            value={v.documento}
            onChange={cambiar('documento')}
          />
          <span className="ayuda">Si el cliente ya existe, se le suma esta póliza.</span>
        </div>
        <div className="campo">
          <label htmlFor="telefono">Teléfono</label>
          <input id="telefono" name="telefono" value={v.telefono} onChange={cambiar('telefono')} />
        </div>
      </div>

      <div className="campo">
        <label htmlFor="email">Correo</label>
        <input id="email" name="email" type="email" value={v.email} onChange={cambiar('email')} />
      </div>

      <h2 style={{ marginBottom: 0 }}>Respaldo</h2>

      <div className="campo">
        <label htmlFor="pdf">PDF de la emisión</label>
        <input id="pdf" name="pdf" type="file" accept="application/pdf" />
        <span className="ayuda">
          El sistema lee el PDF y avisa si algún dato no coincide con lo que escribiste.
        </span>
      </div>

      <div className="campo">
        <label htmlFor="observaciones">Observaciones</label>
        <textarea
          id="observaciones"
          name="observaciones"
          rows={2}
          value={v.observaciones}
          onChange={cambiar('observaciones')}
        />
      </div>

      <div className="fila-acciones">
        <button type="submit" disabled={enviando}>
          {enviando ? 'Guardando…' : 'Guardar emisión'}
        </button>
        {hayDiferencias && (
          <button type="submit" name="forzar" value="si" className="peligro" disabled={enviando}>
            Guardar de todos modos
          </button>
        )}
      </div>
    </form>
  );
}
