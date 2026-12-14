/** "olú <hola@x.com>" → { nombre: 'olú', email: 'hola@x.com' }; "hola@x.com" → solo email. */
export function leerRemitente(texto: string): { nombre?: string; email: string } {
  const m = /^\s*"?([^"<]*?)"?\s*<\s*([^<>\s]+)\s*>\s*$/.exec(texto);
  if (m) return m[1] ? { nombre: m[1], email: m[2] } : { email: m[2] };
  return { email: texto.trim() };
}
