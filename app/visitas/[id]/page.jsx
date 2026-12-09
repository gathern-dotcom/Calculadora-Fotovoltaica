'use client';

import AuthGate from '../../../components/AuthGate';
import VisitaForm from '../../../components/VisitaForm';

export default function VisitaPage({ params }) {
  return (
    <AuthGate>
      {({ perfil, salir }) => <VisitaForm proyectoId={idDesdeUrl(params.id)} perfil={perfil} salir={salir} />}
    </AuthGate>
  );
}

// Sin señal, el service worker puede servir la página guardada de otra visita:
// el id se toma de la dirección real para abrir la visita correcta.
function idDesdeUrl(idServidor) {
  if (typeof window === 'undefined') return idServidor;
  const m = window.location.pathname.match(/^\/visitas\/([^/]+)/);
  return m ? decodeURIComponent(m[1]) : idServidor;
}
