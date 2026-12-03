import { Sujeto } from '../patrones/observador';
import type { ProblemDetails } from './types';

/** Error de la API con un mensaje apto para mostrar al usuario (RNF-23). */
export class ApiError extends Error {
  readonly status: number;
  readonly problem?: ProblemDetails;

  constructor(status: number, message: string, problem?: ProblemDetails) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.problem = problem;
  }

  /** Errores de validación por campo (HTTP 400 de ASP.NET Core). */
  get fieldErrors(): Record<string, string[]> {
    return this.problem?.errors ?? {};
  }
}

// ---------------------------------------------------------------------------
// Patrón Singleton: una sola instancia guarda el token de la sesión.
// ---------------------------------------------------------------------------
export class SesionToken {
  private static instancia: SesionToken | null = null;
  private static readonly CLAVE = 'as.token';
  private memoria: string | null = null;

  private constructor() {}

  static get(): SesionToken {
    return (SesionToken.instancia ??= new SesionToken());
  }

  private almacen(): Storage | null {
    try {
      return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
    } catch {
      return null;
    }
  }

  get token(): string | null {
    return this.almacen()?.getItem(SesionToken.CLAVE) ?? this.memoria;
  }

  guardar(token: string) {
    this.memoria = token;
    this.almacen()?.setItem(SesionToken.CLAVE, token);
  }

  limpiar() {
    this.memoria = null;
    this.almacen()?.removeItem(SesionToken.CLAVE);
  }
}

/** Atajo usado por la app y las pruebas. */
export const tokenStore = {
  get: () => SesionToken.get().token,
  set: (t: string) => SesionToken.get().guardar(t),
  clear: () => SesionToken.get().limpiar(),
};

// ---------------------------------------------------------------------------
// Patrón Observer: eventos de sesión. La capa HTTP avisa y el AuthProvider reacciona.
// ---------------------------------------------------------------------------
export type EventoSesion = 'expirada';
export const eventosSesion = new Sujeto<EventoSesion>();

// ---------------------------------------------------------------------------
// Patrón Strategy: cómo viaja una petición. La app elige la estrategia al iniciar:
// la API real (fetch) o la API simulada en el navegador (modo demostración).
// ---------------------------------------------------------------------------
export type Query = Record<string, string | number | boolean | undefined | null>;

export interface Peticion {
  metodo: string;
  ruta: string;
  query: URLSearchParams;
  /** JSON o FormData (multipart) */
  cuerpo?: unknown;
  token: string | null;
}

export interface Respuesta {
  status: number;
  data: unknown;
}

export interface Transporte {
  enviar(p: Peticion): Promise<Respuesta>;
}

export const API_BASE = '/api';

/** Estrategia real: fetch contra /api (Nginx la envía a ASP.NET Core). */
export class TransporteFetch implements Transporte {
  constructor(private readonly base = API_BASE) {}

  async enviar(p: Peticion): Promise<Respuesta> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (p.token) headers.Authorization = `Bearer ${p.token}`;
    let body: BodyInit | undefined;
    if (typeof FormData !== 'undefined' && p.cuerpo instanceof FormData) body = p.cuerpo;
    else if (p.cuerpo !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(p.cuerpo);
    }
    const qs = p.query.toString();
    let res: Response;
    try {
      res = await fetch(`${this.base}${p.ruta}${qs ? `?${qs}` : ''}`, { method: p.metodo, headers, body });
    } catch {
      throw new ApiError(0, 'No se pudo conectar con el servidor. Verifique su conexión.');
    }
    const texto = await res.text();
    let data: unknown;
    try {
      data = texto ? JSON.parse(texto) : undefined;
    } catch {
      data = texto;
    }
    return { status: res.status, data };
  }
}

/** Firma de la API simulada (src/mocks/server.ts). */
export type MockFetch = (
  method: string,
  path: string,
  query: URLSearchParams,
  body: unknown,
  token: string | null,
) => Promise<{ status: number; data: unknown }>;

/** Patrón Adapter: adapta la API simulada (una función) a la interfaz Transporte. */
export class TransporteSimulado implements Transporte {
  constructor(private readonly api: MockFetch) {}

  enviar(p: Peticion): Promise<Respuesta> {
    return this.api(p.metodo, p.ruta, p.query, p.cuerpo, p.token);
  }
}

let transporte: Transporte = new TransporteFetch();

/** Cambia la estrategia de transporte (al iniciar la app o en las pruebas). */
export function usarTransporte(t: Transporte) {
  transporte = t;
}

// ---------------------------------------------------------------------------
// Petición genérica
// ---------------------------------------------------------------------------
export interface RequestOptions {
  query?: Query;
  body?: unknown;
  /** Si se envía, la petición es multipart/form-data (documentos) */
  form?: FormData;
  /** No cerrar sesión ante un 401 (p. ej. en el propio login) */
  skipAuthRedirect?: boolean;
}

function buildQuery(query?: Query): URLSearchParams {
  const params = new URLSearchParams();
  if (!query) return params;
  for (const [k, v] of Object.entries(query)) {
    if (v !== undefined && v !== null && v !== '') params.set(k, String(v));
  }
  return params;
}

const MENSAJES_POR_ESTADO: Record<number, string> = {
  400: 'Los datos enviados no son válidos. Revise el formulario.',
  401: 'Su sesión no es válida o ha expirado. Inicie sesión nuevamente.',
  403: 'No tiene permisos para realizar esta acción.',
  404: 'No se encontró el recurso solicitado.',
  409: 'La operación no se puede realizar en el estado actual del expediente.',
  413: 'El archivo supera el tamaño máximo permitido.',
  423: 'La cuenta está bloqueada temporalmente por intentos fallidos. Intente más tarde.',
  429: 'Demasiadas peticiones. Espere un momento e intente de nuevo.',
  503: 'El servicio no está disponible en este momento. Intente más tarde.',
};

export function mensajeError(status: number, problem?: ProblemDetails): string {
  // Solo se muestran los mensajes de negocio que la API marca como "detail" o "title";
  // nunca trazas ni detalles técnicos (RNF-23).
  if (problem?.detail && status < 500) return problem.detail;
  if (problem?.title && status < 500 && !problem.title.startsWith('One or more')) return problem.title;
  return MENSAJES_POR_ESTADO[status] ?? 'Ocurrió un error inesperado. Intente nuevamente.';
}

async function request<T>(metodo: string, ruta: string, opts: RequestOptions = {}): Promise<T> {
  const { status, data } = await transporte.enviar({
    metodo,
    ruta,
    query: buildQuery(opts.query),
    cuerpo: opts.form ?? opts.body,
    token: tokenStore.get(),
  });

  if (status >= 200 && status < 300) return data as T;

  const problem = typeof data === 'object' && data !== null ? (data as ProblemDetails) : undefined;
  if (status === 401 && !opts.skipAuthRedirect) {
    tokenStore.clear();
    eventosSesion.notificar('expirada');
  }
  throw new ApiError(status, mensajeError(status, problem), problem);
}

export const http = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, extra?: Partial<RequestOptions>) => request<T>('POST', path, { body, ...extra }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  del: <T>(path: string) => request<T>('DELETE', path),
  postForm: <T>(path: string, form: FormData) => request<T>('POST', path, { form }),
};
