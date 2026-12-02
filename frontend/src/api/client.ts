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

// ---------- Token de sesión ----------
const TOKEN_KEY = 'as.token';
let unauthorizedHandler: (() => void) | null = null;

function safeStorage(): Storage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

export const tokenStore = {
  get(): string | null {
    return safeStorage()?.getItem(TOKEN_KEY) ?? memoryToken;
  },
  set(token: string) {
    memoryToken = token;
    safeStorage()?.setItem(TOKEN_KEY, token);
  },
  clear() {
    memoryToken = null;
    safeStorage()?.removeItem(TOKEN_KEY);
  },
};
let memoryToken: string | null = null;

/** El AuthProvider se suscribe para cerrar la sesión cuando la API responde 401. */
export function onUnauthorized(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

// ---------- Petición ----------
export type Query = Record<string, string | number | boolean | undefined | null>;

export interface RequestOptions {
  query?: Query;
  body?: unknown;
  /** Si se envía, la petición es multipart/form-data (documentos) */
  form?: FormData;
  /** No cerrar sesión ante un 401 (p. ej. en el propio login) */
  skipAuthRedirect?: boolean;
}

/** Firma de la API simulada (src/mocks). Devuelve el status y el cuerpo. */
export type MockFetch = (
  method: string,
  path: string,
  query: URLSearchParams,
  body: unknown,
  token: string | null,
) => Promise<{ status: number; data: unknown }>;

let mockFetch: MockFetch | null = null;
export function useMockBackend(fn: MockFetch | null) {
  mockFetch = fn;
}

export const API_BASE = '/api';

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

async function request<T>(method: string, path: string, opts: RequestOptions = {}): Promise<T> {
  const params = buildQuery(opts.query);
  const token = tokenStore.get();
  let status: number;
  let data: unknown;

  if (mockFetch) {
    ({ status, data } = await mockFetch(method, path, params, opts.form ?? opts.body, token));
  } else {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    let body: BodyInit | undefined;
    if (opts.form) body = opts.form;
    else if (opts.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(opts.body);
    }
    const qs = params.toString();
    let res: Response;
    try {
      res = await fetch(`${API_BASE}${path}${qs ? `?${qs}` : ''}`, { method, headers, body });
    } catch {
      throw new ApiError(0, 'No se pudo conectar con el servidor. Verifique su conexión.');
    }
    status = res.status;
    const text = await res.text();
    try {
      data = text ? JSON.parse(text) : undefined;
    } catch {
      data = text;
    }
  }

  if (status >= 200 && status < 300) return data as T;

  const problem = typeof data === 'object' && data !== null ? (data as ProblemDetails) : undefined;
  if (status === 401 && !opts.skipAuthRedirect) {
    tokenStore.clear();
    unauthorizedHandler?.();
  }
  throw new ApiError(status, mensajeError(status, problem), problem);
}

export const http = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown, extra?: Partial<RequestOptions>) =>
    request<T>('POST', path, { body, ...extra }),
  put: <T>(path: string, body?: unknown) => request<T>('PUT', path, { body }),
  del: <T>(path: string) => request<T>('DELETE', path),
  postForm: <T>(path: string, form: FormData) => request<T>('POST', path, { form }),
};
