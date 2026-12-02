import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { ETIQUETA_ROL, menuPara } from '../domain/roles';

export const MODO_MOCK = import.meta.env.VITE_USE_MOCKS === 'true';

export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="6" fill="#fff" fillOpacity="0.15" />
      <path d="M13 7h6v6h6v6h-6v6h-6v-6H7v-6h6z" fill="currentColor" />
    </svg>
  );
}

/** Plantilla de pantallas internas: barra superior, menú por rol y contenido. */
export function Layout() {
  const { usuario, logout } = useAuth();
  const [abierto, setAbierto] = useState(false);
  const loc = useLocation();
  useEffect(() => setAbierto(false), [loc.pathname]);
  if (!usuario) return null;
  const menu = menuPara(usuario.roles);

  return (
    <div className="app">
      <header className="topbar">
        <button type="button" className="btn-menu btn-sm" aria-label="Abrir menú" aria-expanded={abierto} onClick={() => setAbierto((v) => !v)}>
          ☰
        </button>
        <NavLink to="/inicio" className="marca">
          <Logo />
          <span>Autorización Sanitaria</span>
        </NavLink>
        <span className="espacio" />
        <div className="usuario">
          {usuario.nombre}
          <small>{usuario.roles.map((r) => ETIQUETA_ROL[r]).join(' · ')}</small>
        </div>
        <button type="button" className="btn-sm" onClick={() => logout('manual')}>
          Cerrar sesión
        </button>
      </header>
      <aside className={`sidebar ${abierto ? 'abierto' : ''}`}>
        <nav aria-label="Menú principal">
          {menu.map((m) => (
            <NavLink key={m.ruta} to={m.ruta} end={m.ruta === '/establecimientos' || m.ruta === '/solicitudes' || m.ruta === '/autorizaciones'}>
              {m.etiqueta}
            </NavLink>
          ))}
          <NavLink to="/consulta-publica">Consulta pública</NavLink>
        </nav>
        {MODO_MOCK && <div className="pie">Modo demostración: datos simulados en el navegador.</div>}
      </aside>
      <main className="contenido" id="contenido">
        <Outlet />
      </main>
    </div>
  );
}
