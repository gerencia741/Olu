// Leer y escribir CSV. Lógica pura: corre igual en el navegador y en el servidor.
//
// Excel en español guarda los CSV con punto y coma y, si no se elige
// "CSV UTF-8", en Windows-1252: aquí se aceptan las dos cosas.

/** Bytes del archivo a texto: UTF-8 si es válido, si no Windows-1252 (lo que usa Excel). */
export function decodificar(bytes: Uint8Array): string {
  let texto: string;
  try {
    texto = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    texto = new TextDecoder('windows-1252').decode(bytes);
  }
  return texto.replace(/^﻿/, '');
}

/** Coma, punto y coma o tabulador: el que más aparece en la primera línea (fuera de comillas). */
export function detectarSeparador(texto: string): ',' | ';' | '\t' {
  const cuenta = { ',': 0, ';': 0, '\t': 0 };
  let entreComillas = false;
  for (const ch of texto) {
    if (ch === '"') entreComillas = !entreComillas;
    else if (!entreComillas && (ch === '\n' || ch === '\r')) break;
    else if (!entreComillas && ch in cuenta) cuenta[ch as keyof typeof cuenta]++;
  }
  if (cuenta[';'] > cuenta[','] && cuenta[';'] >= cuenta['\t']) return ';';
  if (cuenta['\t'] > cuenta[',']) return '\t';
  return ',';
}

/** RFC 4180: comillas dobles, comillas escapadas ("") y saltos de línea dentro de un campo. */
export function leerCsv(texto: string, separador = detectarSeparador(texto)): string[][] {
  const filas: string[][] = [];
  let fila: string[] = [];
  let campo = '';
  let entreComillas = false;
  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (entreComillas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campo += '"';
          i++;
        } else entreComillas = false;
      } else campo += ch;
    } else if (ch === '"' && campo === '') {
      entreComillas = true;
    } else if (ch === separador) {
      fila.push(campo);
      campo = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      fila.push(campo);
      filas.push(fila);
      fila = [];
      campo = '';
    } else campo += ch;
  }
  if (campo !== '' || fila.length) {
    fila.push(campo);
    filas.push(fila);
  }
  // Fuera las filas vacías (Excel deja algunas al final).
  return filas.filter((f) => f.some((c) => c.trim() !== ''));
}

/**
 * Un valor listo para una celda. Si empieza con = + - @ se le antepone un
 * apóstrofo: así Excel no lo ejecuta como fórmula (inyección de fórmulas).
 */
export function celda(valor: unknown, separador: string): string {
  let s = valor === null || valor === undefined ? '' : String(valor);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /["\r\n]/.test(s) || s.includes(separador) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Filas a texto CSV, con BOM para que Excel reconozca los acentos. */
export function escribirCsv(filas: unknown[][], separador: ',' | ';' = ';'): string {
  return '﻿' + filas.map((f) => f.map((v) => celda(v, separador)).join(separador)).join('\r\n') + '\r\n';
}
