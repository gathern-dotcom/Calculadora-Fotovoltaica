'use client';

import AuthGate from '../../components/AuthGate';
import PaginaHojas from '../../components/hojas-vida/PaginaHojas';
import HojasVidaLista from '../../components/hojas-vida/HojasVidaLista';

export default function HojasVidaPage() {
  return (
    <AuthGate>
      {({ perfil, salir }) => (
        <PaginaHojas perfil={perfil} salir={salir}>
          {/* Navegación completa: sin señal, el service worker sirve la página guardada */}
          <HojasVidaLista perfil={perfil} onAbrir={id => window.location.assign(`/hojas-vida/${id}`)} />
        </PaginaHojas>
      )}
    </AuthGate>
  );
}
