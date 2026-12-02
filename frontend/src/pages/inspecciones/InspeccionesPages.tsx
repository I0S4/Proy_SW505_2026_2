import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { inspeccionesApi } from '../../api/services';
import type { ConclusionInspeccion, ItemVerificacion, ObservacionCrear } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Alerta, Badge, Campo, Card, Cargando, Encabezado, ErrorApi, Modal, SelectorArchivo, Vacio } from '../../components/ui';
import { ETIQUETA_INSPECCION } from '../../domain/estados';
import { fechaHora } from '../../domain/formato';
import { useAccion, useAsync } from '../../hooks/useAsync';
import { EditorObservaciones, observacionesValidas, TablaDocumentos } from '../expedientes/componentes';

const ETQ_CONCLUSION: Record<ConclusionInspeccion, string> = {
  Conforme: 'Conforme',
  ConObservaciones: 'Con observaciones',
  NoConforme: 'No conforme',
};

/** Bandeja del inspector (CUS-20 para el rol Inspector) */
export function MisInspeccionesPage() {
  const { data, loading, error } = useAsync(() => inspeccionesApi.mias(), []);
  const pendientes = (data ?? []).filter((i) => i.estado === 'Programada' || i.estado === 'Reprogramada');
  const otras = (data ?? []).filter((i) => !pendientes.includes(i));
  const tabla = (items: typeof pendientes) => (
    <div className="tabla-wrap">
      <table>
        <thead><tr><th>Fecha</th><th>Expediente</th><th>Establecimiento</th><th>Dirección</th><th>Tipo</th><th>Estado</th></tr></thead>
        <tbody>
          {items.map((i) => (
            <tr key={i.idInspeccion}>
              <td><Link to={`/inspecciones/${i.idInspeccion}`}>{fechaHora(i.fechaProgramada)}</Link></td>
              <td>{i.numeroExpediente}</td>
              <td>{i.establecimiento}<br /><span className="muted">{i.sede}</span></td>
              <td>{i.direccionSede}</td>
              <td>{i.tipoInspeccion}</td>
              <td>{ETIQUETA_INSPECCION[i.estado]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <>
      <Encabezado titulo="Mis inspecciones" cus="CUS-11" />
      <ErrorApi error={error} />
      {loading ? <Cargando /> : (
        <>
          <Card titulo="Pendientes">{pendientes.length ? tabla(pendientes) : <Vacio>No tiene inspecciones pendientes.</Vacio>}</Card>
          {otras.length > 0 && <Card titulo="Historial">{tabla(otras)}</Card>}
        </>
      )}
    </>
  );
}

function ModalNoRealizada({ id, onCerrar, onHecho }: { id: number; onCerrar: () => void; onHecho: () => void }) {
  const [motivo, setMotivo] = useState('');
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await ejecutar(() => inspeccionesApi.noRealizada(id, motivo))) onHecho();
  };
  return (
    <Modal titulo="Registrar inspección no realizada" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <p className="muted" style={{ margin: 0 }}>La inspección quedará marcada para que el evaluador la reprograme.</p>
        <Campo etiqueta="Motivo" requerido>{(i) => <textarea id={i} value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ej.: local cerrado, no se permitió el acceso" />}</Campo>
        <div className="acciones derecha">
          <button type="button" onClick={onCerrar}>Volver</button>
          <button type="submit" className="btn-peligro" disabled={enviando || !motivo.trim()}>Registrar</button>
        </div>
      </form>
    </Modal>
  );
}

/** CUS-11 Registrar resultado de inspección (RF-22 a RF-24) */
export function InspeccionPage() {
  const id = Number(useParams().id);
  const { tieneRol, usuario } = useAuth();
  const insp = useAsync(() => inspeccionesApi.obtener(id), [id]);
  const [respuestas, setRespuestas] = useState<Record<string, { respuesta?: 'SI' | 'NO' | 'NA'; comentario?: string }>>({});
  const [hallazgos, setHallazgos] = useState<ObservacionCrear[]>([]);
  const [conclusion, setConclusion] = useState<ConclusionInspeccion | ''>('');
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errArchivo, setErrArchivo] = useState<string | null>(null);
  const [noRealizada, setNoRealizada] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const [intento, setIntento] = useState(false);
  const { enviando, error, ejecutar } = useAccion();

  const lista = insp.data?.listaVerificacion ?? [];
  useEffect(() => {
    if (insp.data) setRespuestas(Object.fromEntries(insp.data.listaVerificacion.map((it) => [it.idItem, { respuesta: it.respuesta ?? undefined, comentario: it.comentario ?? '' }])));
  }, [insp.data]);
  const secciones = useMemo(() => {
    const m = new Map<string, ItemVerificacion[]>();
    for (const it of lista) m.set(it.seccion, [...(m.get(it.seccion) ?? []), it]);
    return [...m];
  }, [lista]);

  if (insp.loading && !insp.data) return <Cargando />;
  if (!insp.data) return <ErrorApi error={insp.error} />;
  const i = insp.data;
  const pendiente = i.estado === 'Programada' || i.estado === 'Reprogramada';
  const asignado = i.inspectores.some((p) => p.id === usuario?.id);
  const editable = pendiente && tieneRol('Inspector') && asignado;
  const sinResponder = lista.filter((it) => !respuestas[it.idItem]?.respuesta);
  const noCumple = lista.filter((it) => respuestas[it.idItem]?.respuesta === 'NO');

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setIntento(true);
    if (sinResponder.length || !conclusion || !archivos.length || !observacionesValidas(hallazgos)) return;
    if (conclusion !== 'Conforme' && !hallazgos.length) return;
    const r = await ejecutar(() =>
      inspeccionesApi.registrarResultado(
        id,
        {
          respuestas: lista.map((it) => ({ idItem: it.idItem, respuesta: respuestas[it.idItem].respuesta!, comentario: respuestas[it.idItem].comentario || undefined })),
          hallazgos,
          conclusion,
        },
        archivos,
      ),
    );
    if (r) {
      setAviso(hallazgos.length ? 'Resultado registrado. El expediente pasó a "Observado" y se notificó al titular.' : 'Resultado registrado. El expediente pasó a "Inspeccionado".');
      void insp.recargar();
    }
  };

  const generarHallazgos = () =>
    setHallazgos((p) => [
      ...p,
      ...noCumple
        .filter((it) => !p.some((h) => h.descripcion.includes(it.pregunta)))
        .map((it) => ({ descripcion: `${it.seccion}: no cumple – ${it.pregunta}`, severidad: 'Moderada' as const, plazoDias: 10 })),
    ]);

  return (
    <>
      <Encabezado
        titulo={`Inspección ${i.tipoInspeccion.toLowerCase()}`}
        cus="CUS-11"
        descripcion={<>{i.establecimiento} · {i.direccionSede} · {fechaHora(i.fechaProgramada)} · <Badge tono={pendiente ? 'info' : 'neutral'}>{ETIQUETA_INSPECCION[i.estado]}</Badge></>}
      >
        <Link to={`/expedientes/${i.idSolicitud}`} className="btn">Ver expediente {i.numeroExpediente}</Link>
        {editable && <button type="button" onClick={() => setNoRealizada(true)}>No se pudo realizar</button>}
      </Encabezado>
      {aviso && <Alerta tipo="ok">{aviso}</Alerta>}
      {pendiente && tieneRol('Inspector') && !asignado && <Alerta tipo="warn">Esta inspección está asignada a otro inspector.</Alerta>}
      {i.motivo && <Alerta tipo="info">Motivo registrado: {i.motivo}</Alerta>}
      <ErrorApi error={error} />

      <form onSubmit={enviar} noValidate>
        <Card titulo="Lista de verificación" acciones={<span className="cus">RF-22 · generada según tipo y categoría</span>}>
          {intento && sinResponder.length > 0 && <Alerta tipo="error">Faltan responder {sinResponder.length} ítem(s).</Alerta>}
          {secciones.map(([sec, items]) => (
            <div key={sec} style={{ marginBottom: 12 }}>
              <h3>{sec}</h3>
              <div className="tabla-wrap">
                <table>
                  <thead><tr><th style={{ width: '50%' }}>Ítem</th><th>Respuesta</th><th>Comentario</th></tr></thead>
                  <tbody>
                    {items.map((it) => {
                      const r = respuestas[it.idItem] ?? {};
                      return (
                        <tr key={it.idItem} style={intento && !r.respuesta ? { background: 'var(--c-error-bg)' } : undefined}>
                          <td>{it.pregunta}</td>
                          <td>
                            <div className="acciones" role="radiogroup" aria-label={it.pregunta}>
                              {(['SI', 'NO', 'NA'] as const).map((v) => (
                                <label key={v} style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                                  <input
                                    type="radio"
                                    name={it.idItem}
                                    checked={r.respuesta === v}
                                    disabled={!editable}
                                    onChange={() => setRespuestas((p) => ({ ...p, [it.idItem]: { ...p[it.idItem], respuesta: v } }))}
                                  />
                                  {v === 'SI' ? 'Sí' : v === 'NO' ? 'No' : 'N/A'}
                                </label>
                              ))}
                            </div>
                          </td>
                          <td>
                            <input
                              aria-label={`Comentario: ${it.pregunta}`}
                              value={r.comentario ?? ''}
                              disabled={!editable}
                              onChange={(e) => setRespuestas((p) => ({ ...p, [it.idItem]: { ...p[it.idItem], comentario: e.target.value } }))}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </Card>

        {editable ? (
          <>
            <Card titulo="Hallazgos" acciones={noCumple.length > 0 && <button type="button" className="btn-sm" onClick={generarHallazgos}>Crear desde ítems "No" ({noCumple.length})</button>}>
              <EditorObservaciones items={hallazgos} onCambio={setHallazgos} etiqueta="Hallazgos" />
              {intento && conclusion && conclusion !== 'Conforme' && !hallazgos.length && <Alerta tipo="error">Registre los hallazgos que sustentan la conclusión.</Alerta>}
            </Card>
            <Card titulo="Conclusión y evidencias">
              <div className="grid grid-2">
                <Campo etiqueta="Conclusión" requerido error={intento && !conclusion ? 'Seleccione la conclusión.' : null}>
                  {(idc, a) => (
                    <select id={idc} {...a} value={conclusion} onChange={(e) => setConclusion(e.target.value as ConclusionInspeccion)}>
                      <option value="">Seleccione…</option>
                      {Object.entries(ETQ_CONCLUSION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  )}
                </Campo>
                <Campo etiqueta="Acta firmada y fotografías" requerido error={errArchivo ?? (intento && !archivos.length ? 'Adjunte al menos el acta.' : null)} ayuda="PDF, JPG o PNG.">
                  {(idf, a) => <SelectorArchivo id={idf} {...a} formatos={['pdf', 'jpg', 'jpeg', 'png']} multiple archivos={archivos} onCambio={setArchivos} onError={setErrArchivo} />}
                </Campo>
              </div>
              {hallazgos.length > 0 && <Alerta tipo="warn">Con hallazgos, el expediente pasará a "Observado" y se notificará al titular (CUS-12).</Alerta>}
              <div className="acciones derecha">
                <button type="submit" className="btn-primario" disabled={enviando}>{enviando ? 'Registrando…' : 'Registrar resultado'}</button>
              </div>
            </Card>
          </>
        ) : (
          i.estado === 'Realizada' && (
            <Card titulo="Resultado">
              <p><strong>Conclusión:</strong> {i.conclusion ? ETQ_CONCLUSION[i.conclusion] : '—'}</p>
              <TablaDocumentos documentos={i.evidencias} />
            </Card>
          )
        )}
      </form>
      {noRealizada && (
        <ModalNoRealizada
          id={id}
          onCerrar={() => setNoRealizada(false)}
          onHecho={() => {
            setNoRealizada(false);
            setAviso('Inspección registrada como no realizada. El evaluador la reprogramará.');
            void insp.recargar();
          }}
        />
      )}
    </>
  );
}
