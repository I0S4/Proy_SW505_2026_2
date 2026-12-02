import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useMockBackend } from './api/client';
import { App } from './App';
import './styles.css';

async function iniciar() {
  // Modo demostración: la API simulada solo se incluye en el bundle si se activa.
  if (import.meta.env.VITE_USE_MOCKS === 'true') {
    const { crearMockFetch } = await import('./mocks/server');
    useMockBackend(crearMockFetch({ latenciaMs: 150 }));
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}

void iniciar();
