import './globals.css';
import RegistrarSW from '../components/RegistrarSW';

export const metadata = {
  title: 'Dimensionador FV — Sinergy Soluciones Integrales',
  description: 'Herramienta de dimensionamiento técnico, cotización y gestión de proyectos fotovoltaicos aislados (off-grid) en Colombia.',
  appleWebApp: { capable: true, title: 'Sinergy FV', statusBarStyle: 'default' },
  icons: { icon: '/icon-192.png', apple: '/icon-192.png' }
};

export const viewport = {
  themeColor: '#0040CC'
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body className="bg-white text-[#4D4D4D] antialiased min-h-screen flex flex-col font-sans">
        <RegistrarSW />
        {children}
      </body>
    </html>
  );
}
