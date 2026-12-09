// Permite instalar la app en el celular ("Agregar a pantalla de inicio")
export default function manifest() {
  return {
    name: 'Sinergy · Visitas de campo',
    short_name: 'Sinergy FV',
    description: 'Dimensionador fotovoltaico y visitas de viabilidad de Sinergy',
    start_url: '/visitas',
    scope: '/',
    display: 'standalone',
    background_color: '#F8FAFC',
    theme_color: '#0040CC',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}
