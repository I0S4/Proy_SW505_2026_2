import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { eventosSesion, tokenStore } from '../api/client';
import { authApi } from '../api/services';
import type { LoginResponse, RegistroCuenta, Rol, Usuario } from '../api/types';

const IDLE_MINUTOS = Number(import.meta.env.VITE_IDLE_MINUTES ?? 15) || 15; // RNF-03
const USER_KEY = 'as.usuario';
const EXP_KEY = 'as.expira';

type MotivoCierre = 'manual' | 'inactividad' | 'expirada' | null;

interface AuthState {
  usuario: Usuario | null;
  /** true mientras se valida una sesión guardada al recargar la página */
  verificando: boolean;
  motivoCierre: MotivoCierre;
  login: (email: string, password: string) => Promise<Usuario>;
  /** Crea una cuenta de titular y deja la sesión iniciada. */
  registrar: (datos: RegistroCuenta) => Promise<Usuario>;
  logout: (motivo?: MotivoCierre) => void;
  tieneRol: (...roles: Rol[]) => boolean;
}

const Ctx = createContext<AuthState | null>(null);

function leerUsuario(): Usuario | null {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as Usuario) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(() => (tokenStore.get() ? leerUsuario() : null));
  const [verificando, setVerificando] = useState(() => !!tokenStore.get());
  const [motivoCierre, setMotivoCierre] = useState<MotivoCierre>(null);
  const idleTimer = useRef<number | undefined>(undefined);
  const expTimer = useRef<number | undefined>(undefined);

  const limpiar = useCallback(() => {
    tokenStore.clear();
    try {
      sessionStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(EXP_KEY);
    } catch {
      /* ignorar */
    }
    window.clearTimeout(idleTimer.current);
    window.clearTimeout(expTimer.current);
    setUsuario(null);
  }, []);

  const logout = useCallback(
    (motivo: MotivoCierre = 'manual') => {
      if (tokenStore.get()) authApi.logout().catch(() => undefined); // registra en bitácora; si falla no importa
      limpiar();
      setMotivoCierre(motivo);
    },
    [limpiar],
  );

  const programarExpiracion = useCallback(
    (expiraEn: string) => {
      window.clearTimeout(expTimer.current);
      const ms = Date.parse(expiraEn) - Date.now();
      if (ms > 0) expTimer.current = window.setTimeout(() => logout('expirada'), Math.min(ms, 2_147_000_000));
    },
    [logout],
  );

  const iniciarSesion = useCallback(
    (r: LoginResponse) => {
      tokenStore.set(r.token);
      try {
        sessionStorage.setItem(USER_KEY, JSON.stringify(r.usuario));
        sessionStorage.setItem(EXP_KEY, r.expiraEn);
      } catch {
        /* ignorar */
      }
      programarExpiracion(r.expiraEn);
      setMotivoCierre(null);
      setUsuario(r.usuario);
      return r.usuario;
    },
    [programarExpiracion],
  );

  const login = useCallback(
    async (email: string, password: string) => iniciarSesion(await authApi.login({ email, password })),
    [iniciarSesion],
  );

  const registrar = useCallback(
    async (datos: RegistroCuenta) => iniciarSesion(await authApi.registrar(datos)),
    [iniciarSesion],
  );

  // Patrón Observer: la capa HTTP avisa que la API respondió 401 y aquí se cierra la sesión.
  useEffect(
    () =>
      eventosSesion.suscribir(() => {
        limpiar();
        setMotivoCierre('expirada');
      }),
    [limpiar],
  );

  // Al recargar la página se confirma que el token guardado sigue vigente.
  useEffect(() => {
    if (!tokenStore.get()) return;
    authApi
      .me()
      .then((u) => {
        setUsuario(u);
        const exp = sessionStorage.getItem(EXP_KEY);
        if (exp) programarExpiracion(exp);
      })
      .catch(() => limpiar())
      .finally(() => setVerificando(false));
  }, [limpiar, programarExpiracion]);

  // RNF-03: cierre por inactividad.
  useEffect(() => {
    if (!usuario) return;
    const reiniciar = () => {
      window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => logout('inactividad'), IDLE_MINUTOS * 60_000);
    };
    const eventos = ['mousemove', 'keydown', 'click', 'scroll', 'touchstart'] as const;
    eventos.forEach((e) => window.addEventListener(e, reiniciar, { passive: true }));
    reiniciar();
    return () => {
      eventos.forEach((e) => window.removeEventListener(e, reiniciar));
      window.clearTimeout(idleTimer.current);
    };
  }, [usuario, logout]);

  const valor = useMemo<AuthState>(
    () => ({
      usuario,
      verificando,
      motivoCierre,
      login,
      registrar,
      logout,
      tieneRol: (...roles) => !!usuario?.roles.some((r) => roles.includes(r)),
    }),
    [usuario, verificando, motivoCierre, login, registrar, logout],
  );

  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return c;
}
