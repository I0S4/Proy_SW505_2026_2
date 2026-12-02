import { useState } from 'react';
import { documentosApi } from '../../api/services';
import type { Documento, ObservacionCrear, Severidad } from '../../api/types';
import { Campo, ErrorApi, Modal, Vacio } from '../../components/ui';
import { fecha, fechaHora, tamano } from '../../domain/formato';
import { useAccion, useAsync } from '../../hooks/useAsync';

export const SEVERIDADES: Severidad[] = ['Leve', 'Moderada', 'Grave'];
export const PLAZO_POR_SEVERIDAD: Record<Severidad, number> = { Leve: 10, Moderada: 10, Grave: 5 };

/** Editor de observaciones / hallazgos con severidad y plazo (RF-24). */
export function EditorObservaciones({
  items,
  onCambio,
  etiqueta = 'Observaciones',
}: {
  items: ObservacionCrear[];
  onCambio: (o: ObservacionCrear[]) => void;
  etiqueta?: string;
}) {
  const set = (i: number, k: keyof ObservacionCrear, v: string | number) =>
    onCambio(items.map((o, j) => (j === i ? { ...o, [k]: v } : o)));
  return (
    <div>
      <div className="encabezado" style={{ marginBottom: 6 }}>
        <h3 style={{ margin: 0 }}>{etiqueta}</h3>
        <button type="button" className="btn-sm" onClick={() => onCambio([...items, { descripcion: '', severidad: 'Moderada', plazoDias: 10 }])}>
          + Agregar
        </button>
      </div>
      {items.length === 0 && <p className="muted">Sin {etiqueta.toLowerCase()}.</p>}
      {items.map((o, i) => (
        <div key={i} className="grid" style={{ gridTemplateColumns: '1fr 130px 100px auto', alignItems: 'end', marginBottom: 8 }}>
          <Campo etiqueta="Descripción" requerido>
            {(id) => <input id={id} value={o.descripcion} onChange={(e) => set(i, 'descripcion', e.target.value)} />}
          </Campo>
          <Campo etiqueta="Severidad">
            {(id) => (
              <select
                id={id}
                value={o.severidad}
                onChange={(e) => {
                  const s = e.target.value as Severidad;
                  onCambio(items.map((x, j) => (j === i ? { ...x, severidad: s, plazoDias: PLAZO_POR_SEVERIDAD[s] } : x)));
                }}
              >
                {SEVERIDADES.map((s) => <option key={s}>{s}</option>)}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Plazo (días)">
            {(id) => <input id={id} type="number" min={1} max={60} value={o.plazoDias} onChange={(e) => set(i, 'plazoDias', Number(e.target.value))} />}
          </Campo>
          <button type="button" className="btn-sm" aria-label={`Quitar ${etiqueta.toLowerCase()} ${i + 1}`} onClick={() => onCambio(items.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}

export const observacionesValidas = (o: ObservacionCrear[]) => o.every((x) => x.descripcion.trim() && x.plazoDias > 0);

/** Botón de descarga mediante enlace firmado (RF-18). */
export function BotonDescarga({ doc }: { doc: Documento }) {
  const { enviando, error, ejecutar } = useAccion();
  return (
    <>
      <button
        type="button"
        className="btn-link"
        disabled={enviando}
        onClick={async () => {
          const r = await ejecutar(() => documentosApi.enlaceDescarga(doc.idDocumento));
          if (r) window.open(r.url, '_blank', 'noopener');
        }}
      >
        {doc.nombreArchivo}
      </button>
      {error ? <ErrorApi error={error} /> : null}
    </>
  );
}

function ModalVersiones({ doc, onCerrar }: { doc: Documento; onCerrar: () => void }) {
  const { data: versiones, error } = useAsync(() => documentosApi.versiones(doc.idDocumento), [doc.idDocumento]);
  return (
    <Modal titulo={`Versiones: ${doc.nombreRequisito ?? doc.nombreArchivo}`} onCerrar={onCerrar}>
      <ErrorApi error={error} />
      {versiones && (
        <table>
          <thead><tr><th>Versión</th><th>Archivo</th><th>Cargado</th></tr></thead>
          <tbody>
            {versiones.map((v) => (
              <tr key={v.idDocumento}>
                <td>v{v.version}</td>
                <td><BotonDescarga doc={v} /></td>
                <td>{fechaHora(v.fechaCarga)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="acciones derecha" style={{ marginTop: 12 }}>
        <button type="button" onClick={onCerrar}>Cerrar</button>
      </div>
    </Modal>
  );
}

/** Tabla de documentos del expediente con descarga y versiones (RF-16 a RF-18). */
export function TablaDocumentos({ documentos }: { documentos: Documento[] }) {
  const [versiones, setVersiones] = useState<Documento | null>(null);
  if (!documentos.length) return <Vacio>Sin documentos.</Vacio>;
  return (
    <div className="tabla-wrap">
      <table>
        <thead>
          <tr><th>Requisito / tipo</th><th>Archivo</th><th>Emisor</th><th>Emisión</th><th>Vence</th><th>Versión</th><th>Revisión</th></tr>
        </thead>
        <tbody>
          {documentos.map((d) => (
            <tr key={d.idDocumento}>
              <td>{d.nombreRequisito ?? d.tipoDocumento}<br /><span className="muted">{d.tipoDocumento}</span></td>
              <td><BotonDescarga doc={d} /><br /><span className="muted">{tamano(d.tamanoBytes)}</span></td>
              <td>{d.emisor ?? '—'}</td>
              <td>{fecha(d.fechaEmision)}</td>
              <td>{fecha(d.fechaVencimiento)}</td>
              <td>
                v{d.version}
                {d.version > 1 && (
                  <> · <button type="button" className="btn-link" onClick={() => setVersiones(d)}>historial</button></>
                )}
              </td>
              <td>{d.conforme === true ? '✔ Conforme' : d.conforme === false ? '✖ No conforme' : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {versiones && <ModalVersiones doc={versiones} onCerrar={() => setVersiones(null)} />}
    </div>
  );
}
