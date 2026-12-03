import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { TransporteSimulado, usarTransporte } from './api/client';
import { App } from './App';
import './styles.css';

async function iniciar() {
  // Patrón Strategy: en modo demostración se cambia el transporte por la API simulada.
  // Por defecto se usa TransporteFetch contra la API real. El mock solo entra al bundle si se activa.
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { crearMockFetch } = await import('./mocks/server');
    usarTransporte(new TransporteSimulado(crearMockFetch({ latenciaMs: 150 })));
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void iniciar();
