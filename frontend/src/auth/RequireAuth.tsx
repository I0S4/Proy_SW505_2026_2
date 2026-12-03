import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Rol } from '../api/types';
import { Cargando } from '../components/ui';
import { useAuth } from './AuthContext';

/**
 * Patrón Proxy de protección: se interpone entre la ruta y la pantalla real y solo la deja
 * pasar si hay sesión (CUS-01) y, si se indican, alguno de los roles (RNF-04).
 * La API vuelve a validar el rol en cada endpoint; esto solo evita mostrar pantallas inútiles.
 */
export function RequireAuth({ roles, children }: { roles?: Rol[]; children: ReactNode }) {
  const { usuario, verificando, tieneRol, motivoCierre } = useAuth();
  const loc = useLocation();
  if (verificando) return <Cargando texto="Verificando sesión…" />;
  if (!usuario) {
    // Se recuerda la página solo si la sesión venció; tras cerrar sesión a propósito puede entrar otra persona.
    const recordar = motivoCierre !== 'manual';
    return <Navigate to="/login" replace state={recordar ? { desde: loc.pathname + loc.search } : null} />;
  }
  if (roles && !tieneRol(...roles)) return <Navigate to="/sin-permiso" replace />;
  return <>{children}</>;
}
