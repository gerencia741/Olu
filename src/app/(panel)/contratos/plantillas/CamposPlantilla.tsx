import { AyudaTexto } from '../AyudaTexto.tsx';

/** Los campos de una plantilla (nueva o para editar). */
export function CamposPlantilla({
  p,
  campos,
}: {
  p: { id: string; nombre: string; titulo: string; cuerpo: string; diasParaFirmar: number | null; activo: boolean };
  campos: { clave: string; etiqueta: string }[];
}) {
  return (
    <>
      <div className="pareja">
        <div className="campo">
          <label htmlFor="p-nombre">Nombre de la plantilla</label>
          <input id="p-nombre" name="nombre" defaultValue={p.nombre} maxLength={120} required placeholder="Ej.: Prestación de servicios" />
        </div>
        <div className="campo">
          <label htmlFor="p-dias">Días para firmar</label>
          <input id="p-dias" name="diasParaFirmar" type="number" min={1} max={365} defaultValue={p.diasParaFirmar ?? ''} />
          <span className="ayuda">Desde que se manda. Vacío: sin plazo.</span>
        </div>
      </div>
      <div className="campo">
        <label htmlFor="p-titulo">Título del contrato</label>
        <input id="p-titulo" name="titulo" defaultValue={p.titulo} maxLength={200} />
      </div>
      <div className="campo">
        <label htmlFor="p-cuerpo">Texto</label>
        <textarea id="p-cuerpo" name="cuerpo" defaultValue={p.cuerpo} rows={26} className="editor-contrato" required />
        <AyudaTexto campos={campos} conVariables />
      </div>
      {p.id && (
        <label className="casilla-texto">
          <input type="checkbox" name="activo" defaultChecked={p.activo} /> Se ofrece al crear contratos
        </label>
      )}
    </>
  );
}
