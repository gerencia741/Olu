'use client';
import { useActionState, useEffect, useRef, useState, startTransition } from 'react';
import type { EstadoFirma } from './acciones.ts';

type Accion = (p: EstadoFirma, datos: FormData) => Promise<EstadoFirma>;

const ANCHO = 600;
const ALTO = 200;

/** Recuadro para dibujar la firma con el dedo o el mouse, o escribirla. */
export function Firmar({ firmar, rechazar, nombreSugerido }: { firmar: Accion; rechazar: Accion; nombreSugerido: string }) {
  const lienzo = useRef<HTMLCanvasElement>(null);
  const dibujando = useRef(false);
  const [vacio, setVacio] = useState(true);
  const [nombre, setNombre] = useState(nombreSugerido);
  const [aviso, setAviso] = useState('');
  const [estado, enviar, pendiente] = useActionState(firmar, {});
  const [estadoR, enviarR, pendienteR] = useActionState(rechazar, {});
  const [verRechazo, setVerRechazo] = useState(false);

  useEffect(() => {
    const c = lienzo.current!.getContext('2d')!;
    c.lineWidth = 2.5;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.strokeStyle = '#1a1a2e';
  }, []);

  const punto = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * ANCHO) / r.width, y: ((e.clientY - r.top) * ALTO) / r.height };
  };

  const empezar = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dibujando.current = true;
    const c = lienzo.current!.getContext('2d')!;
    const p = punto(e);
    c.beginPath();
    c.moveTo(p.x, p.y);
    c.lineTo(p.x + 0.1, p.y + 0.1);
    c.stroke();
    setVacio(false);
  };
  const mover = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dibujando.current) return;
    const c = lienzo.current!.getContext('2d')!;
    const p = punto(e);
    c.lineTo(p.x, p.y);
    c.stroke();
  };
  const terminar = () => {
    dibujando.current = false;
  };

  const borrar = () => {
    lienzo.current!.getContext('2d')!.clearRect(0, 0, ANCHO, ALTO);
    setVacio(true);
  };

  /** Escribe el nombre en el recuadro, en letra manuscrita. */
  const escribir = () => {
    if (nombre.trim().length < 3) {
      setAviso('Escribe primero tu nombre completo.');
      return;
    }
    setAviso('');
    borrar();
    const c = lienzo.current!.getContext('2d')!;
    let tam = 64;
    c.fillStyle = '#1a1a2e';
    c.textBaseline = 'middle';
    c.textAlign = 'center';
    do {
      c.font = `italic ${tam}px "Segoe Script", "Brush Script MT", "Snell Roundhand", cursive`;
      tam -= 4;
    } while (c.measureText(nombre).width > ANCHO - 40 && tam > 20);
    c.fillText(nombre.trim(), ANCHO / 2, ALTO / 2);
    setVacio(false);
  };

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (vacio) {
            setAviso('Dibuja tu firma en el recuadro (o toca «Usar mi nombre escrito»).');
            return;
          }
          setAviso('');
          const d = new FormData(e.currentTarget);
          d.set('firma', lienzo.current!.toDataURL('image/png'));
          startTransition(() => enviar(d));
        }}
      >
        <div className="campo">
          <label htmlFor="f-nombre">Tu nombre completo</label>
          <input id="f-nombre" name="nombre" value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} autoComplete="name" required />
        </div>
        <div className="campo">
          <label id="f-firma">Tu firma</label>
          <canvas
            ref={lienzo}
            width={ANCHO}
            height={ALTO}
            className="lienzo-firma"
            aria-labelledby="f-firma"
            role="img"
            onPointerDown={empezar}
            onPointerMove={mover}
            onPointerUp={terminar}
            onPointerCancel={terminar}
          />
          <div className="fila-acciones">
            <button type="button" className="secundario" onClick={borrar}>
              Borrar
            </button>
            <button type="button" className="secundario" onClick={escribir}>
              Usar mi nombre escrito
            </button>
          </div>
        </div>
        <label className="casilla-texto">
          <input type="checkbox" name="acepto" value="si" required /> Leí el contrato y acepto firmarlo electrónicamente.
        </label>
        {(aviso || estado.error) && (
          <p className="error" role="alert">
            {aviso || estado.error}
          </p>
        )}
        <div className="fila-acciones">
          <button type="submit" disabled={pendiente}>
            {pendiente ? 'Firmando…' : 'Firmar contrato'}
          </button>
          <button type="button" className="enlace" onClick={() => setVerRechazo((v) => !v)}>
            No quiero firmarlo
          </button>
        </div>
      </form>

      {verRechazo && (
        <form action={enviarR} className="rechazo-contrato">
          <div className="campo">
            <label htmlFor="f-motivo">¿Por qué? (opcional, lo verá la empresa)</label>
            <textarea id="f-motivo" name="motivo" rows={2} maxLength={1000} />
          </div>
          {estadoR.error && <p className="error">{estadoR.error}</p>}
          <button type="submit" className="secundario" disabled={pendienteR}>
            {pendienteR ? 'Enviando…' : 'No firmar'}
          </button>
        </form>
      )}
    </>
  );
}
