import { useCallback, useEffect, useRef, useState } from 'react';

/** Carga datos de la API y expone estado de carga, error y recarga. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const ultima = useRef(0);

  const cargar = useCallback(async () => {
    const n = ++ultima.current;
    setLoading(true);
    setError(null);
    try {
      const r = await fn();
      if (n === ultima.current) setData(r);
    } catch (e) {
      if (n === ultima.current) setError(e);
    } finally {
      if (n === ultima.current) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  return { data, error, loading, recargar: cargar, setData };
}

/** Ejecuta una acción (POST/PUT) controlando el estado "enviando" y el error. */
export function useAccion() {
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const ejecutar = useCallback(async <R,>(fn: () => Promise<R>): Promise<R | undefined> => {
    setEnviando(true);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError(e);
      return undefined;
    } finally {
      setEnviando(false);
    }
  }, []);
  return { enviando, error, setError, ejecutar };
}
