'use client';
import { useEffect } from 'react';
import { leer } from './acciones.ts';

/**
 * Al abrir una conversación: la marca leída (desde el navegador, no al
 * renderizar, para que una precarga no la dé por vista) y lleva la lista de
 * mensajes al último cada vez que llega o sale uno.
 */
export function AlVer({ id, noLeida, cuantos }: { id: string; noLeida: boolean; cuantos: number }) {
  useEffect(() => {
    if (noLeida) void leer(id);
  }, [id, noLeida]);

  useEffect(() => {
    const lista = document.getElementById('mensajes');
    if (lista) lista.scrollTop = lista.scrollHeight;
  }, [id, cuantos]);

  return null;
}
