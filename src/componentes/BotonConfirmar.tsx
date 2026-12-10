'use client';

/** Botón de envío que pide confirmación antes (para lo que borra datos). */
export function BotonConfirmar({ pregunta, children, className, title }: { pregunta: string; children: React.ReactNode; className?: string; title?: string }) {
  return (
    <button type="submit" className={className} title={title} onClick={(e) => !confirm(pregunta) && e.preventDefault()}>
      {children}
    </button>
  );
}
