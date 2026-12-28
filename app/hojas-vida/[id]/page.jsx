'use client';

import AuthGate from '../../../components/AuthGate';
import PaginaHojas from '../../../components/hojas-vida/PaginaHojas';
import HojaVidaDetalle from '../../../components/hojas-vida/HojaVidaDetalle';

export default function HojaVidaPage({ params }) {
  return (
    <AuthGate>
      {({ perfil, salir }) => (
        <PaginaHojas perfil={perfil} salir={salir}>
          <HojaVidaDetalle id={idDesdeUrl(params.id)} perfil={perfil} onVolver={() => window.location.assign('/hojas-vida')} />
        </PaginaHojas>
      )}
    </AuthGate>
  );
}

// Sin señal, el service worker puede servir la página guardada de otra hoja:
// el id se toma de la dirección real.
function idDesdeUrl(idServidor) {
  if (typeof window === 'undefined') return idServidor;
  const m = window.location.pathname.match(/^\/hojas-vida\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : idServidor;
}
