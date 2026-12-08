import type { Metadata } from 'next';
import './globals.css';
import './crm.css';

export const metadata: Metadata = {
  title: 'CRM',
  description: 'CRM configurable para cualquier industria',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
