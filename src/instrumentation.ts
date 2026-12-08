// Next.js llama register() una vez al arrancar el servidor. En Node se deja
// corriendo el proceso de las automatizaciones (ver instrumentacion-node.ts).
// La condición va así, literal, para que Next no lo empaquete para "edge".

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    await import('./instrumentacion-node.ts');
  }
}
