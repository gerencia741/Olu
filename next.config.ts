import type { NextConfig } from 'next';

const produccion = process.env.NODE_ENV === 'production';

const config: NextConfig = {
  serverExternalPackages: ['@prisma/client', 'bcryptjs', 'pdfjs-dist'],
  poweredByHeader: false,
  // Importar contactos manda el CSV entero (hasta 5.000 filas) a una acción del servidor.
  experimental: { serverActions: { bodySizeLimit: '10mb' } },
  async headers() {
    return [
      {
        source: '/:ruta*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
          // Solo con HTTPS de verdad: en local rompería http://localhost.
          ...(produccion ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
        ],
      },
      {
        // Nadie puede meter el CRM en un iframe (clickjacking). Los formularios,
        // reservas, encuestas y páginas públicas (/f, /r, /e, /p) sí, porque se incrustan en
        // la web de cada empresa.
        source: '/((?!f/|r/|e/|p/).*)',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
};

export default config;
