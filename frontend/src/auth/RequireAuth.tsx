import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import type { Rol } from '../api/types';
import { Cargando } from '../components/ui';
import { useAuth } from './AuthContext';

/**
 * Protege una ruta: exige sesión (CUS-01) y, si se indican, alguno de los roles (RNF-04).
 * La API vuelve a validar el rol en cada endpoint; esto solo evita mostrar pantallas inútiles.
 */
export function RequireAuth({ roles, children }: { roles?: Rol[]; children: ReactNode }) {
  const { usuario, verificando, tieneRol } = useAuth();
  const loc = useLocation();
  if (verificando) return <Cargando texto="Verificando sesión…" />;
  if (!usuario) return <Navigate to="/login" replace state={{ desde: loc.pathname + loc.search }} />;
  if (roles && !tieneRol(...roles)) return <Navigate to="/sin-permiso" replace />;
  return <>{children}</>;
}
