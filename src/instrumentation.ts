// Next.js llama register() una vez al arrancar el servidor. En Node se revisan
// las variables de entorno y se deja corriendo el proceso de las
// automatizaciones (ver instrumentacion-node.ts).
// La condición va así, literal, para que Next no lo empaquete para "edge".

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { revisarEntorno } = await import('./nucleo/entorno.ts');
    const produccion = process.env.NODE_ENV === 'production';
    const { errores, avisos } = revisarEntorno(process.env, produccion);
    for (const a of avisos) console.warn(`[entorno] ${a}`);
    for (const e of errores) console.error(`[entorno] ${e}`);
    if (errores.length && produccion) {
      // Salir en vez de quedar arriba respondiendo errores: así el hosting marca
      // el despliegue como fallido y sigue sirviendo la versión anterior.
      console.error('[entorno] Configuración incompleta: el servidor no arranca.');
      process.exit(1);
    }
    await import('./instrumentacion-node.ts');
  }
}
