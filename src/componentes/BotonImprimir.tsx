'use client';

export function BotonImprimir({ texto = 'Imprimir o guardar PDF' }: { texto?: string }) {
  return (
    <button type="button" className="secundario" onClick={() => window.print()}>
      {texto}
    </button>
  );
}
