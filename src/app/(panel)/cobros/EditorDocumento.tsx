'use client';
import { useMemo, useState, type ReactNode } from 'react';
import { Formulario, type Estado } from '@/componentes/Formulario.tsx';
import { aMonto, totales, LINEA, type Linea } from '@/cobros/reglas.ts';

type Accion = (p: Estado, datos: FormData) => Promise<Estado>;

interface Props {
  accion: Accion;
  tipo: 'COTIZACION' | 'COBRO';
  contacto: { id: string; nombre: string };
  oportunidades: { id: string; titulo: string }[];
  productos: { id: string; nombre: string; precio: number }[];
  moneda: string;
  inicial: { oportunidadId: string; titulo: string; notas: string; venceEn: string; lineas: Linea[] };
  /** Cobro recurrente: sin fecha de vencimiento (la pone cada periodo), título obligatorio y campos propios. */
  recurrente?: { campos: ReactNode; boton: string };
}

type Fila = { descripcion: string; cantidad: string; precio: string; descuento: string; impuesto: string; productoId: string | null };

const aFila = (l: Linea): Fila => ({
  descripcion: l.descripcion,
  cantidad: String(l.cantidad),
  precio: String(l.precio),
  descuento: String(l.descuento || ''),
  impuesto: String(l.impuesto || ''),
  productoId: l.productoId ?? null,
});

export function EditorDocumento({ accion, tipo, contacto, oportunidades, productos, moneda, inicial, recurrente }: Props) {
  const vacia = (impuesto = ''): Fila => ({ descripcion: '', cantidad: '1', precio: '', descuento: '', impuesto, productoId: null });
  const [filas, setFilas] = useState<Fila[]>(inicial.lineas.length ? inicial.lineas.map(aFila) : [vacia()]);
  const cambiar = (i: number, p: Partial<Fila>) => setFilas((f) => f.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const lineas = filas.map((f) => ({
    descripcion: f.descripcion,
    cantidad: f.cantidad,
    precio: f.precio || '0',
    descuento: f.descuento || '0',
    impuesto: f.impuesto || '0',
    productoId: f.productoId,
  }));
  const calculo = useMemo(() => {
    const validas = lineas.flatMap((l) => {
      const r = LINEA.safeParse({ ...l, descripcion: l.descripcion || '-' });
      return r.success ? [r.data] : [];
    });
    return totales(validas);
  }, [JSON.stringify(lineas)]); // eslint-disable-line react-hooks/exhaustive-deps
  const m = (c: number) => new Intl.NumberFormat('es-EC', { style: 'currency', currency: moneda }).format(aMonto(c));

  return (
    <Formulario accion={accion} boton={recurrente?.boton ?? 'Guardar borrador'}>
      <input type="hidden" name="contactoId" value={contacto.id} />
      <input type="hidden" name="lineas" value={JSON.stringify(lineas)} />
      <div className="pareja tres">
        <div className="campo">
          <label>Cliente</label>
          <input value={contacto.nombre} disabled />
        </div>
        <div className="campo">
          <label htmlFor="d-oport">Oportunidad</label>
          <select id="d-oport" name="oportunidadId" defaultValue={inicial.oportunidadId}>
            <option value="">Ninguna</option>
            {oportunidades.map((o) => (
              <option key={o.id} value={o.id}>
                {o.titulo}
              </option>
            ))}
          </select>
        </div>
        {!recurrente && (
          <div className="campo">
            <label htmlFor="d-vence">{tipo === 'COTIZACION' ? 'Válida hasta' : 'Vence'}</label>
            <input id="d-vence" name="venceEn" type="date" defaultValue={inicial.venceEn} />
          </div>
        )}
      </div>
      <div className="campo">
        <label htmlFor="d-titulo">{recurrente ? 'Título' : 'Título (opcional)'}</label>
        <input
          id="d-titulo"
          name="titulo"
          maxLength={200}
          required={!!recurrente}
          defaultValue={inicial.titulo}
          placeholder={recurrente ? 'Mensualidad del plan de mantenimiento' : 'Mantenimiento anual'}
        />
      </div>

      <fieldset className="lineas">
        <legend>Detalle</legend>
        <div className="tabla-desplazable">
        <table className="tabla lineas-doc">
          <thead>
            <tr>
              <th>Descripción</th>
              <th className="num">Cantidad</th>
              <th className="num">Precio</th>
              <th className="num">Desc. %</th>
              <th className="num">IVA %</th>
              <th className="num">Importe</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {filas.map((f, i) => (
              <tr key={i}>
                <td className="desc">
                  <input aria-label={`Descripción de la línea ${i + 1}`} value={f.descripcion} maxLength={300} onChange={(e) => cambiar(i, { descripcion: e.target.value, productoId: null })} />
                </td>
                <td>
                  <input className="corto" aria-label="Cantidad" inputMode="decimal" value={f.cantidad} onChange={(e) => cambiar(i, { cantidad: e.target.value })} />
                </td>
                <td>
                  <input className="corto" aria-label="Precio" inputMode="decimal" value={f.precio} onChange={(e) => cambiar(i, { precio: e.target.value })} />
                </td>
                <td>
                  <input className="corto" aria-label="Descuento" inputMode="decimal" value={f.descuento} onChange={(e) => cambiar(i, { descuento: e.target.value })} />
                </td>
                <td>
                  <input className="corto" aria-label="IVA" inputMode="decimal" value={f.impuesto} onChange={(e) => cambiar(i, { impuesto: e.target.value })} />
                </td>
                <td className="num">{calculo.lineas[i] ? m(calculo.lineas[i].base) : ''}</td>
                <td>
                  <button type="button" className="secundario" title="Quitar línea" disabled={filas.length === 1} onClick={() => setFilas((x) => x.filter((_, j) => j !== i))}>
                    ✕
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
        <div className="fila-acciones">
          <button type="button" className="secundario" onClick={() => setFilas((x) => [...x, vacia(x.at(-1)?.impuesto)])}>
            Agregar línea
          </button>
          {productos.length > 0 && (
            <select
              aria-label="Agregar un producto"
              value=""
              onChange={(e) => {
                const p = productos.find((x) => x.id === e.target.value);
                if (!p) return;
                const nueva = { ...vacia(filas.at(-1)?.impuesto), descripcion: p.nombre, precio: String(p.precio), productoId: p.id };
                setFilas((x) => (x.length === 1 && !x[0].descripcion && !x[0].precio ? [nueva] : [...x, nueva]));
              }}
            >
              <option value="">Agregar un producto…</option>
              {productos.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="totales-editor">
          <div>Subtotal {m(calculo.subtotal)}</div>
          {calculo.impuestos > 0 && <div>IVA {m(calculo.impuestos)}</div>}
          <strong>Total {m(calculo.total)}</strong>
        </div>
      </fieldset>

      {recurrente?.campos}

      <div className="campo">
        <label htmlFor="d-notas">Notas para el cliente</label>
        <textarea id="d-notas" name="notas" rows={3} maxLength={4000} defaultValue={inicial.notas} placeholder="Condiciones, tiempos de entrega, forma de pago…" />
      </div>
    </Formulario>
  );
}
