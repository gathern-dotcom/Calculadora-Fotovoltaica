'use client';

import AuthGate from '../../../components/AuthGate';
import VisitaForm from '../../../components/VisitaForm';

export default function VisitaPage({ params }) {
  return <AuthGate>{({ perfil, salir }) => <VisitaForm proyectoId={params.id} perfil={perfil} salir={salir} />}</AuthGate>;
}
