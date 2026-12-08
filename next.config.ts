import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['@prisma/client', 'bcryptjs', 'pdfjs-dist'],
};

export default config;
