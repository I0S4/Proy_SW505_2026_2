import { useEffect, useId, useRef, type ReactNode } from 'react';
import { ApiError } from '../api/client';
import type { EstadoExpediente } from '../api/types';
import { ETIQUETA_ESTADO, ORDEN_ESTADOS, TONO_ESTADO, type Tono } from '../domain/estados';
import { tamano } from '../domain/formato';
import { validarArchivo } from '../domain/validacion';

export function Encabezado({ titulo, cus, descripcion, children }: { titulo: string; cus?: string; descripcion?: ReactNode; children?: ReactNode }) {
  return (
    <div className="encabezado">
      <div>
        <h1>
          {titulo}
          {cus && <span className="cus">{cus}</span>}
        </h1>
        {descripcion && <p>{descripcion}</p>}
      </div>
      {children && <div className="acciones">{children}</div>}
    </div>
  );
}

export function Card({ titulo, children, acciones }: { titulo?: ReactNode; children: ReactNode; acciones?: ReactNode }) {
  return (
    <section className="card">
      {(titulo || acciones) && (
        <div className="encabezado" style={{ marginBottom: 8 }}>
          {titulo ? <h2>{titulo}</h2> : <span />}
          {acciones && <div className="acciones">{acciones}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function Alerta({ tipo = 'info', children }: { tipo?: 'error' | 'ok' | 'warn' | 'info'; children: ReactNode }) {
  if (!children) return null;
  return (
    <div className={`alerta alerta-${tipo}`} role={tipo === 'error' ? 'alert' : 'status'}>
      {children}
    </div>
  );
}

/** Muestra un error de la API con sus errores por campo, sin detalles técnicos (RNF-23). */
export function ErrorApi({ error }: { error: unknown }) {
  if (!error) return null;
  const msg = error instanceof ApiError ? error.message : 'Ocurrió un error inesperado. Intente nuevamente.';
  const campos = error instanceof ApiError ? Object.values(error.fieldErrors).flat() : [];
  const extra = campos.filter((c) => c !== msg);
  return (
    <Alerta tipo="error">
      {msg}
      {extra.length > 0 && (
        <ul>
          {extra.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
    </Alerta>
  );
}

export function Badge({ tono = 'neutral', children }: { tono?: Tono; children: ReactNode }) {
  return <span className={`badge tono-${tono}`}>{children}</span>;
}

export function EstadoBadge({ estado }: { estado: EstadoExpediente }) {
  return <Badge tono={TONO_ESTADO[estado]}>{ETIQUETA_ESTADO[estado]}</Badge>;
}

/** Recorrido del expediente por sus estados. */
export function FlujoEstados({ estado, historial }: { estado: EstadoExpediente; historial: EstadoExpediente[] }) {
  const visitados = new Set(historial);
  const lista: EstadoExpediente[] = ORDEN_ESTADOS.filter((e) => e !== 'Denegado' && e !== 'Aprobado');
  lista.push(estado === 'Denegado' ? 'Denegado' : 'Aprobado');
  return (
    <ol className="flujo-estados" aria-label="Estados del expediente">
      {lista.map((e) => (
        <li key={e} className={e === estado ? 'actual' : visitados.has(e) ? 'hecho' : ''} aria-current={e === estado ? 'step' : undefined}>
          {ETIQUETA_ESTADO[e]}
        </li>
      ))}
    </ol>
  );
}

export function Cargando({ texto = 'Cargando…' }: { texto?: string }) {
  return (
    <div className="cargando" role="status">
      <span className="spinner" aria-hidden />
      {texto}
    </div>
  );
}

export function Vacio({ children }: { children: ReactNode }) {
  return <div className="vacio">{children}</div>;
}

interface CampoProps {
  etiqueta: string;
  requerido?: boolean;
  error?: string | null;
  ayuda?: ReactNode;
  className?: string;
  children: (id: string, extra: { 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode;
}

/** Envoltorio accesible de un control: etiqueta, ayuda y error asociados por id. */
export function Campo({ etiqueta, requerido, error, ayuda, className, children }: CampoProps) {
  const id = useId();
  const desc = error ? `${id}-err` : ayuda ? `${id}-ayuda` : undefined;
  return (
    <div className={`campo ${className ?? ''}`}>
      <label htmlFor={id} className={requerido ? 'req' : undefined}>
        {etiqueta}
      </label>
      {children(id, { 'aria-invalid': error ? true : undefined, 'aria-describedby': desc })}
      {error ? (
        <span id={`${id}-err`} className="error">
          {error}
        </span>
      ) : (
        ayuda && (
          <span id={`${id}-ayuda`} className="ayuda">
            {ayuda}
          </span>
        )
      )}
    </div>
  );
}

export function Modal({ titulo, onCerrar, children }: { titulo: string; onCerrar: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('input, select, textarea, button')?.focus();
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('keydown', esc);
      prev?.focus();
    };
  }, [onCerrar]);
  return (
    <div className="modal-fondo" onMouseDown={(e) => e.target === e.currentTarget && onCerrar()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={titulo} ref={ref}>
        <h2>{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

/** Selector de archivo con validación de formato y tamaño en el cliente (RNF-12, RNF-13). */
export function SelectorArchivo({
  formatos,
  multiple,
  archivos,
  onCambio,
  onError,
  id,
  ...aria
}: {
  formatos: string[];
  multiple?: boolean;
  archivos: File[];
  onCambio: (f: File[]) => void;
  onError?: (msg: string | null) => void;
  id?: string;
  'aria-invalid'?: boolean;
  'aria-describedby'?: string;
}) {
  const accept = formatos.map((f) => '.' + f).join(',');
  return (
    <div>
      <input
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        {...aria}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          const err = files.map((f) => validarArchivo(f, formatos)).find(Boolean) ?? null;
          onError?.(err);
          if (err) {
            e.target.value = '';
            return;
          }
          onCambio(multiple ? [...archivos, ...files] : files);
          e.target.value = '';
        }}
      />
      {archivos.length > 0 && (
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          {archivos.map((f, i) => (
            <li key={`${f.name}-${i}`} className="archivo">
              {f.name} <span className="muted">({tamano(f.size)})</span>
              <button type="button" className="btn-link" onClick={() => onCambio(archivos.filter((_, j) => j !== i))}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function Tabs<K extends string>({ tabs, activa, onCambio }: { tabs: [K, string][]; activa: K; onCambio: (k: K) => void }) {
  return (
    <div className="tabs" role="tablist">
      {tabs.map(([k, etiqueta]) => (
        <button key={k} type="button" role="tab" aria-selected={activa === k} onClick={() => onCambio(k)}>
          {etiqueta}
        </button>
      ))}
    </div>
  );
}
