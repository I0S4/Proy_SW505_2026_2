// Modales de las acciones sobre un expediente. Cada uno corresponde a un caso de uso.
import { useState, type FormEvent } from 'react';
import { establecimientosApi, expedientesApi, observacionesApi, usuariosApi } from '../../api/services';
import type { ExpedienteDetalle, Observacion, ObservacionCrear } from '../../api/types';
import { Alerta, Campo, ErrorApi, Modal, SelectorArchivo } from '../../components/ui';
import { observacionesAbiertas } from '../../domain/estados';
import { useAccion, useAsync } from '../../hooks/useAsync';
import { EditorObservaciones, observacionesValidas } from './componentes';

interface Props {
  exp: ExpedienteDetalle;
  onCerrar: () => void;
  onHecho: (msg: string) => void;
}

function Pie({ onCerrar, enviando, texto, deshabilitado, clase = 'btn-primario' }: { onCerrar: () => void; enviando: boolean; texto: string; deshabilitado?: boolean; clase?: string }) {
  return (
    <div className="acciones derecha" style={{ marginTop: 16 }}>
      <button type="button" onClick={onCerrar} disabled={enviando}>Cancelar</button>
      <button type="submit" className={clase} disabled={enviando || deshabilitado}>{enviando ? 'Guardando…' : texto}</button>
    </div>
  );
}

/** CUS-07 Verificar admisibilidad (RF-09) */
export function ModalAdmisibilidad({ exp, onCerrar, onHecho }: Props) {
  const conArchivo = new Set(exp.documentos.map((d) => d.idRequisito));
  const [revisados, setRevisados] = useState<Record<number, boolean>>(() =>
    Object.fromEntries(exp.requisitos.map((r) => [r.idRequisito, conArchivo.has(r.idRequisito)])),
  );
  const [motivo, setMotivo] = useState('');
  const [obs, setObs] = useState<ObservacionCrear[]>([]);
  const { enviando, error, ejecutar } = useAccion();
  const incompletos = exp.requisitos.filter((r) => r.obligatorio && !revisados[r.idRequisito]);
  const resultado = incompletos.length || obs.length ? 'Observado' : 'Admitido';

  const toggle = (id: number, v: boolean) => {
    setRevisados((p) => ({ ...p, [id]: v }));
    const r = exp.requisitos.find((x) => x.idRequisito === id)!;
    const texto = `Requisito incompleto: ${r.nombreRequisito}`;
    setObs((p) => (v ? p.filter((o) => o.descripcion !== texto) : [...p, { descripcion: texto, severidad: 'Moderada', plazoDias: 10 }]));
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await ejecutar(() =>
      expedientesApi.admisibilidad(exp.idSolicitud, { resultado, motivo: motivo.trim() || (resultado === 'Admitido' ? 'Requisitos completos' : 'Requisitos incompletos'), observaciones: resultado === 'Observado' ? obs : undefined }),
    );
    if (r) onHecho(resultado === 'Admitido' ? 'Expediente admitido. Ahora puede asignarlo a un evaluador.' : 'Expediente observado. Se notificó al titular.');
  };

  return (
    <Modal titulo="Verificar admisibilidad" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar}>
        <p className="muted">Marque los requisitos presentados correctamente (catálogo v{exp.versionCatalogo}).</p>
        {exp.requisitos.map((r) => (
          <label key={r.idRequisito} style={{ display: 'flex', gap: 8, marginBottom: 4 }}>
            <input type="checkbox" checked={!!revisados[r.idRequisito]} onChange={(e) => toggle(r.idRequisito, e.target.checked)} />
            <span>
              {r.nombreRequisito} {r.obligatorio ? <strong>*</strong> : <span className="muted">(opcional)</span>}
              {!conArchivo.has(r.idRequisito) && <span className="muted"> — sin archivo</span>}
            </span>
          </label>
        ))}
        <div style={{ marginTop: 12 }}>
          <EditorObservaciones items={obs} onCambio={setObs} />
        </div>
        <Campo etiqueta="Motivo / comentario">{(id) => <textarea id={id} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
        <Alerta tipo={resultado === 'Admitido' ? 'ok' : 'warn'}>Resultado: <strong>{resultado}</strong></Alerta>
        <Pie onCerrar={onCerrar} enviando={enviando} texto={resultado === 'Admitido' ? 'Admitir expediente' : 'Observar expediente'} deshabilitado={!observacionesValidas(obs)} clase={resultado === 'Admitido' ? 'btn-ok' : 'btn-primario'} />
      </form>
    </Modal>
  );
}

/** CUS-08 Asignar expediente (RF-11) */
export function ModalAsignar({ exp, onCerrar, onHecho }: Props) {
  const evaluadores = useAsync(() => usuariosApi.listar('Evaluador'), []);
  const [idEv, setIdEv] = useState(0);
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await ejecutar(() => expedientesApi.asignar(exp.idSolicitud, idEv))) onHecho('Expediente asignado. Pasó a "En evaluación".');
  };
  return (
    <Modal titulo="Asignar a evaluador" onCerrar={onCerrar}>
      <ErrorApi error={error || evaluadores.error} />
      <form onSubmit={enviar}>
        <Campo etiqueta="Evaluador sanitario" requerido>
          {(id) => (
            <select id={id} value={idEv} onChange={(e) => setIdEv(Number(e.target.value))}>
              <option value={0}>Seleccione…</option>
              {evaluadores.data?.map((u) => <option key={u.id} value={u.id}>{u.nombre}</option>)}
            </select>
          )}
        </Campo>
        <Pie onCerrar={onCerrar} enviando={enviando} texto="Asignar" deshabilitado={!idEv} />
      </form>
    </Modal>
  );
}

/** CUS-09 Evaluar documentos (RF-18, RF-24) + CUS-12 Notificar observaciones */
export function ModalEvaluarDocumentos({ exp, onCerrar, onHecho }: Props) {
  const [conforme, setConforme] = useState<Record<number, boolean>>(() => Object.fromEntries(exp.documentos.map((d) => [d.idDocumento, d.conforme !== false])));
  const [comentarios, setComentarios] = useState<Record<number, string>>({});
  const [obs, setObs] = useState<ObservacionCrear[]>([]);
  const { enviando, error, ejecutar } = useAccion();
  const noConformes = exp.documentos.filter((d) => !conforme[d.idDocumento]);

  const marcar = (idDoc: number, v: boolean) => {
    setConforme((p) => ({ ...p, [idDoc]: v }));
    const d = exp.documentos.find((x) => x.idDocumento === idDoc)!;
    const texto = `Documento no conforme: ${d.nombreRequisito ?? d.nombreArchivo}`;
    setObs((p) => (v ? p.filter((o) => !o.descripcion.startsWith(texto)) : [...p, { descripcion: texto, severidad: 'Moderada', plazoDias: 10 }]));
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await ejecutar(() =>
      expedientesApi.evaluarDocumentos(exp.idSolicitud, {
        documentos: exp.documentos.map((d) => ({ idDocumento: d.idDocumento, conforme: conforme[d.idDocumento], comentario: comentarios[d.idDocumento] })),
        observaciones: obs,
      }),
    );
    if (r) onHecho(obs.length ? 'Se registraron las observaciones y se notificó al titular (CUS-12).' : 'Evaluación documental conforme. Puede programar la inspección.');
  };

  return (
    <Modal titulo="Evaluar documentos" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar}>
        <div className="tabla-wrap">
          <table>
            <thead><tr><th>Documento</th><th>Conforme</th><th>Comentario</th></tr></thead>
            <tbody>
              {exp.documentos.map((d) => (
                <tr key={d.idDocumento}>
                  <td>{d.nombreRequisito ?? d.nombreArchivo}<br /><span className="muted">{d.nombreArchivo} · v{d.version}</span></td>
                  <td>
                    <label><input type="checkbox" checked={conforme[d.idDocumento]} onChange={(e) => marcar(d.idDocumento, e.target.checked)} /> Sí</label>
                  </td>
                  <td><input aria-label="Comentario" value={comentarios[d.idDocumento] ?? ''} onChange={(e) => setComentarios((p) => ({ ...p, [d.idDocumento]: e.target.value }))} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ marginTop: 12 }}>
          <EditorObservaciones items={obs} onCambio={setObs} />
        </div>
        {noConformes.length > 0 && obs.length === 0 && <Alerta tipo="warn">Registre al menos una observación para los documentos no conformes.</Alerta>}
        <Pie onCerrar={onCerrar} enviando={enviando} texto={obs.length ? 'Registrar y notificar observaciones' : 'Registrar evaluación conforme'} deshabilitado={!observacionesValidas(obs) || (noConformes.length > 0 && obs.length === 0)} />
      </form>
    </Modal>
  );
}

/** CUS-10 Programar inspección (RF-20) */
export function ModalProgramarInspeccion({ exp, onCerrar, onHecho }: Props) {
  const inspectores = useAsync(() => usuariosApi.listar('Inspector'), []);
  const est = useAsync(() => establecimientosApi.obtener(exp.idEstablecimiento), [exp.idEstablecimiento]);
  const [fechaHora, setFechaHora] = useState('');
  const [ids, setIds] = useState<number[]>([]);
  const yaInspeccionado = exp.inspecciones.some((i) => i.estado === 'Realizada');
  const [tipo, setTipo] = useState<'Inicial' | 'Verificacion'>(yaInspeccionado ? 'Verificacion' : 'Inicial');
  const { enviando, error, ejecutar } = useAccion();
  const minimo = new Date(Date.now() + 3600_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const sede = est.data?.sedes.find((s) => s.idSede === exp.idSede);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await ejecutar(() =>
      expedientesApi.programarInspeccion(exp.idSolicitud, { idSede: exp.idSede, fechaProgramada: new Date(fechaHora).toISOString(), idInspectores: ids, tipoInspeccion: tipo }),
    );
    if (r) onHecho('Inspección programada. Se avisó al titular.');
  };
  return (
    <Modal titulo="Programar inspección" onCerrar={onCerrar}>
      <ErrorApi error={error || inspectores.error} />
      <form onSubmit={enviar} className="grid">
        <p className="muted" style={{ margin: 0 }}>Sede: {sede ? `${sede.nombre} — ${sede.direccion}, ${sede.distrito}` : exp.sede}</p>
        <Campo etiqueta="Fecha y hora" requerido>{(id) => <input id={id} type="datetime-local" min={minimo} value={fechaHora} onChange={(e) => setFechaHora(e.target.value)} />}</Campo>
        <Campo etiqueta="Tipo de inspección" requerido>
          {(id) => (
            <select id={id} value={tipo} onChange={(e) => setTipo(e.target.value as 'Inicial' | 'Verificacion')}>
              <option value="Inicial">Inicial</option>
              <option value="Verificacion">De verificación (tras subsanación)</option>
            </select>
          )}
        </Campo>
        <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
          <legend className="req" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Inspectores</legend>
          {inspectores.data?.map((u) => (
            <label key={u.id} style={{ display: 'flex', gap: 8 }}>
              <input type="checkbox" checked={ids.includes(u.id)} onChange={(e) => setIds((p) => (e.target.checked ? [...p, u.id] : p.filter((x) => x !== u.id)))} />
              {u.nombre}
            </label>
          ))}
        </fieldset>
        <Pie onCerrar={onCerrar} enviando={enviando} texto="Programar" deshabilitado={!fechaHora || !ids.length} />
      </form>
    </Modal>
  );
}

/** CUS-14 Verificar subsanación (RF-27) */
export function ModalVerificar({ obs, onCerrar, onHecho }: { obs: Observacion; onCerrar: () => void; onHecho: (m: string) => void }) {
  const [resultado, setResultado] = useState<'Levantada' | 'NoLevantada'>('Levantada');
  const [comentario, setComentario] = useState('');
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await ejecutar(() => observacionesApi.verificar(obs.idObservacion, { resultado, comentario }))) {
      onHecho(resultado === 'Levantada' ? `Observación ${obs.idObservacion} levantada.` : `Observación ${obs.idObservacion} no levantada; el expediente vuelve a "Observado".`);
    }
  };
  return (
    <Modal titulo={`Verificar subsanación ${obs.idObservacion}`} onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <div><strong>Observación:</strong> {obs.descripcion}</div>
        <div><strong>Respuesta del titular:</strong> {obs.subsanacion?.comentario}</div>
        <Campo etiqueta="Resultado" requerido>
          {(id) => (
            <select id={id} value={resultado} onChange={(e) => setResultado(e.target.value as 'Levantada' | 'NoLevantada')}>
              <option value="Levantada">Levantada</option>
              <option value="NoLevantada">No levantada</option>
            </select>
          )}
        </Campo>
        <Campo etiqueta="Sustento" requerido>{(id) => <textarea id={id} value={comentario} onChange={(e) => setComentario(e.target.value)} />}</Campo>
        {resultado === 'NoLevantada' && <Alerta tipo="info">Si hace falta, luego podrá programar una nueva inspección de verificación.</Alerta>}
        <Pie onCerrar={onCerrar} enviando={enviando} texto="Registrar verificación" deshabilitado={!comentario.trim()} />
      </form>
    </Modal>
  );
}

/** CUS-13 Subsanar observaciones (RF-17, RF-26) */
export function ModalSubsanar({ exp, obs, onCerrar, onHecho }: Props & { obs: Observacion }) {
  const [comentario, setComentario] = useState('');
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errArchivo, setErrArchivo] = useState<string | null>(null);
  const [reemplaza, setReemplaza] = useState<number | null>(null);
  const { enviando, error, ejecutar } = useAccion();
  const req = exp.requisitos.find((r) => r.idRequisito === reemplaza);
  const formatos = req ? req.formatos : ['pdf', 'jpg', 'jpeg', 'png'];
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await ejecutar(() => observacionesApi.subsanar(obs.idObservacion, comentario, archivos, reemplaza))) {
      onHecho(`Subsanación de ${obs.idObservacion} registrada.`);
    }
  };
  return (
    <Modal titulo={`Subsanar ${obs.idObservacion}`} onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <Alerta tipo="warn">{obs.descripcion}</Alerta>
        <Campo etiqueta="¿Reemplaza un documento presentado?" ayuda="Si reemplaza un documento, la versión anterior se conserva en el historial.">
          {(id) => (
            <select id={id} value={reemplaza ?? 0} onChange={(e) => { setReemplaza(Number(e.target.value) || null); setArchivos([]); }}>
              <option value={0}>No, solo adjunto evidencias</option>
              {exp.requisitos.map((r) => <option key={r.idRequisito} value={r.idRequisito}>Reemplazar: {r.nombreRequisito}</option>)}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Descripción de la subsanación" requerido>{(id) => <textarea id={id} value={comentario} onChange={(e) => setComentario(e.target.value)} />}</Campo>
        <Campo etiqueta={reemplaza ? 'Nuevo documento (primer archivo) y evidencias' : 'Evidencias'} requerido error={errArchivo}>
          {(id, a) => <SelectorArchivo id={id} {...a} formatos={formatos} multiple archivos={archivos} onCambio={setArchivos} onError={setErrArchivo} />}
        </Campo>
        <Pie onCerrar={onCerrar} enviando={enviando} texto="Enviar subsanación" deshabilitado={!comentario.trim() || !archivos.length} />
      </form>
    </Modal>
  );
}

/** CUS-15 Registrar informe técnico (RF-28) */
export function ModalInformeTecnico({ exp, onCerrar, onHecho }: Props) {
  const [conclusion, setConclusion] = useState<'Favorable' | 'Desfavorable'>('Favorable');
  const [resumen, setResumen] = useState('');
  const [recomendaciones, setRecomendaciones] = useState('');
  const { enviando, error, ejecutar } = useAccion();
  const docsNoConformes = exp.documentos.filter((d) => d.conforme === false).length;
  const ultimaInsp = [...exp.inspecciones].reverse().find((i) => i.estado === 'Realizada');
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await ejecutar(() => expedientesApi.informeTecnico(exp.idSolicitud, { conclusion, resumen, recomendaciones: recomendaciones || undefined }))) {
      onHecho('Informe técnico registrado. El expediente pasó a "En decisión".');
    }
  };
  return (
    <Modal titulo="Informe técnico de evaluación" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <div className="card" style={{ margin: 0, boxShadow: 'none' }}>
          <strong>Consolidado</strong>
          <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
            <li>Documentos: {exp.documentos.length} ({docsNoConformes} no conformes)</li>
            <li>Inspección: {ultimaInsp ? `${ultimaInsp.conclusion ?? '—'} (${ultimaInsp.tipoInspeccion})` : 'sin inspección realizada'}</li>
            <li>Observaciones: {exp.observaciones.length} registradas, {observacionesAbiertas(exp).length} abiertas</li>
          </ul>
        </div>
        <Campo etiqueta="Conclusión" requerido>
          {(id) => (
            <select id={id} value={conclusion} onChange={(e) => setConclusion(e.target.value as 'Favorable' | 'Desfavorable')}>
              <option>Favorable</option>
              <option>Desfavorable</option>
            </select>
          )}
        </Campo>
        <Campo etiqueta="Resumen de la evaluación" requerido ayuda="Mínimo 20 caracteres.">{(id) => <textarea id={id} value={resumen} onChange={(e) => setResumen(e.target.value)} />}</Campo>
        <Campo etiqueta="Recomendaciones">{(id) => <textarea id={id} value={recomendaciones} onChange={(e) => setRecomendaciones(e.target.value)} />}</Campo>
        <Pie onCerrar={onCerrar} enviando={enviando} texto="Registrar informe" deshabilitado={resumen.trim().length < 20} />
      </form>
    </Modal>
  );
}

/** CUS-16 Registrar decisión administrativa (RF-29 a RF-31) */
export function ModalDecision({ exp, onCerrar, onHecho }: Props) {
  const est = useAsync(() => establecimientosApi.obtener(exp.idEstablecimiento), [exp.idEstablecimiento]);
  const [resultado, setResultado] = useState<'Aprobado' | 'Denegado'>(exp.informeTecnico?.conclusion === 'Desfavorable' ? 'Denegado' : 'Aprobado');
  const [fundamento, setFundamento] = useState('');
  const [numero, setNumero] = useState('');
  const [servicios, setServicios] = useState<string[] | null>(null);
  const [archivo, setArchivo] = useState<File[]>([]);
  const [errArchivo, setErrArchivo] = useState<string | null>(null);
  const { enviando, error, ejecutar } = useAccion();
  const abiertas = observacionesAbiertas(exp);
  const noConformes = exp.documentos.filter((d) => d.conforme === false);
  const bloqueado = resultado === 'Aprobado' && (abiertas.length > 0 || noConformes.length > 0); // RF-30
  const servSel = servicios ?? est.data?.servicios ?? [];

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await ejecutar(() =>
      expedientesApi.decidir(exp.idSolicitud, { resultado, fundamento, numeroResolucion: numero, serviciosAutorizados: resultado === 'Aprobado' ? servSel : [] }, archivo[0] ?? null),
    );
    if (r) onHecho(resultado === 'Aprobado' ? 'Autorización aprobada. Se notificó al titular y se actualizó la consulta pública.' : 'Solicitud denegada. Se notificó al titular.');
  };

  return (
    <Modal titulo="Registrar decisión administrativa" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        {exp.informeTecnico && (
          <Alerta tipo={exp.informeTecnico.conclusion === 'Favorable' ? 'ok' : 'warn'}>
            Informe técnico <strong>{exp.informeTecnico.conclusion}</strong>: {exp.informeTecnico.resumen}
          </Alerta>
        )}
        <Campo etiqueta="Decisión" requerido>
          {(id) => (
            <select id={id} value={resultado} onChange={(e) => setResultado(e.target.value as 'Aprobado' | 'Denegado')}>
              <option value="Aprobado">Aprobar</option>
              <option value="Denegado">Denegar</option>
            </select>
          )}
        </Campo>
        {bloqueado && (
          <Alerta tipo="error">
            No se puede aprobar (RF-30):
            <ul>
              {abiertas.length > 0 && <li>{abiertas.length} observación(es) pendiente(s)</li>}
              {noConformes.map((d) => <li key={d.idDocumento}>Requisito no conforme: {d.nombreRequisito ?? d.nombreArchivo}</li>)}
            </ul>
          </Alerta>
        )}
        <Campo etiqueta="Fundamento" requerido>{(id) => <textarea id={id} value={fundamento} onChange={(e) => setFundamento(e.target.value)} />}</Campo>
        <Campo etiqueta="N.° de resolución" requerido>{(id) => <input id={id} value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="RD-0001-2026-DIRIS-LC" />}</Campo>
        {resultado === 'Aprobado' && (
          <fieldset style={{ border: 'none', padding: 0, margin: 0 }}>
            <legend className="req" style={{ fontWeight: 600, fontSize: '0.85rem' }}>Servicios autorizados</legend>
            <div className="check-lista">
              {est.data?.servicios.map((s) => (
                <label key={s}>
                  <input type="checkbox" checked={servSel.includes(s)} onChange={(e) => setServicios(e.target.checked ? [...servSel, s] : servSel.filter((x) => x !== s))} />
                  {s}
                </label>
              ))}
            </div>
          </fieldset>
        )}
        <Campo etiqueta="Resolución firmada (PDF)" requerido error={errArchivo}>
          {(id, a) => <SelectorArchivo id={id} {...a} formatos={['pdf']} archivos={archivo} onCambio={setArchivo} onError={setErrArchivo} />}
        </Campo>
        <Pie
          onCerrar={onCerrar}
          enviando={enviando}
          texto={resultado === 'Aprobado' ? 'Aprobar y emitir autorización' : 'Denegar'}
          clase={resultado === 'Aprobado' ? 'btn-ok' : 'btn-peligro'}
          deshabilitado={bloqueado || !fundamento.trim() || !numero.trim() || !archivo.length || (resultado === 'Aprobado' && !servSel.length)}
        />
      </form>
    </Modal>
  );
}
