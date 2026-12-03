import { useState, type ComponentType, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { expedientesApi, inspeccionesApi } from '../../api/services';
import type { ExpedienteDetalle, Inspeccion, Observacion } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { LineaTiempo } from '../../components/LineaTiempo';
import { Alerta, Badge, Campo, Card, Cargando, Encabezado, ErrorApi, EstadoBadge, FlujoEstados, Modal, Tabs, Vacio } from '../../components/ui';
import { accionesDisponibles, ETIQUETA_ESTADO, ETIQUETA_INSPECCION, ETIQUETA_OBSERVACION, TONO_OBSERVACION, type Accion } from '../../domain/estados';
import { diasRestantesTexto, fecha, fechaHora } from '../../domain/formato';
import { useAccion, useAsync } from '../../hooks/useAsync';
import {
  ModalAdmisibilidad,
  ModalAsignar,
  ModalDecision,
  ModalEvaluarDocumentos,
  ModalInformeTecnico,
  ModalProgramarInspeccion,
  ModalSubsanar,
  ModalVerificar,
} from './acciones';
import { BotonDescarga, TablaDocumentos } from './componentes';

type Tab = 'resumen' | 'documentos' | 'observaciones' | 'inspecciones' | 'linea';

/** Acciones del encabezado que se resuelven en un modal sobre el expediente completo. */
type AccionModal = Exclude<Accion, 'subsanar' | 'verificarSubsanacion' | 'recibir'>;
interface PropsModalExpediente {
  exp: ExpedienteDetalle;
  onCerrar: () => void;
  onHecho: (msg: string) => void;
}

type ModalAbierto =
  | { tipo: AccionModal }
  | { tipo: 'subsanar' | 'verificar'; obs: Observacion }
  | { tipo: 'reprogramar' | 'cancelar'; insp: Inspeccion }
  | null;

/**
 * Patrón Factory (fábrica por registro): a partir del nombre de la acción se obtiene
 * su botón y el componente modal que la ejecuta. Agregar una acción nueva es agregar
 * una entrada aquí; la pantalla no cambia.
 */
const FABRICA_ACCIONES: Record<AccionModal, { texto: string; cus: string; Modal: ComponentType<PropsModalExpediente> }> = {
  admisibilidad: { texto: 'Verificar admisibilidad', cus: 'CUS-07', Modal: ModalAdmisibilidad },
  asignar: { texto: 'Asignar evaluador', cus: 'CUS-08', Modal: ModalAsignar },
  evaluarDocumentos: { texto: 'Evaluar documentos', cus: 'CUS-09', Modal: ModalEvaluarDocumentos },
  programarInspeccion: { texto: 'Programar inspección', cus: 'CUS-10', Modal: ModalProgramarInspeccion },
  informeTecnico: { texto: 'Registrar informe técnico', cus: 'CUS-15', Modal: ModalInformeTecnico },
  decidir: { texto: 'Registrar decisión', cus: 'CUS-16', Modal: ModalDecision },
};
const esAccionModal = (a: string): a is AccionModal => a in FABRICA_ACCIONES;

/** Crea el modal que corresponde a la acción, usando la fábrica. */
function ModalDeFabrica({ accion, ...props }: PropsModalExpediente & { accion: AccionModal }) {
  const { Modal: Componente } = FABRICA_ACCIONES[accion];
  return <Componente {...props} />;
}

/** RF-21 Reprogramar o cancelar una inspección indicando el motivo */
function ModalInspeccion({ insp, modo, onCerrar, onHecho }: { insp: Inspeccion; modo: 'reprogramar' | 'cancelar'; onCerrar: () => void; onHecho: (m: string) => void }) {
  const [motivo, setMotivo] = useState('');
  const [fh, setFh] = useState('');
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const r = await ejecutar(() =>
      modo === 'reprogramar'
        ? inspeccionesApi.reprogramar(insp.idInspeccion, { fechaProgramada: new Date(fh).toISOString(), motivo })
        : inspeccionesApi.cancelar(insp.idInspeccion, motivo),
    );
    if (r) onHecho(modo === 'reprogramar' ? 'Inspección reprogramada; se avisó al titular.' : 'Inspección cancelada.');
  };
  return (
    <Modal titulo={modo === 'reprogramar' ? 'Reprogramar inspección' : 'Cancelar inspección'} onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        {modo === 'reprogramar' && <Campo etiqueta="Nueva fecha y hora" requerido>{(id) => <input id={id} type="datetime-local" value={fh} onChange={(e) => setFh(e.target.value)} />}</Campo>}
        <Campo etiqueta="Motivo" requerido>{(id) => <textarea id={id} value={motivo} onChange={(e) => setMotivo(e.target.value)} />}</Campo>
        <div className="acciones derecha">
          <button type="button" onClick={onCerrar}>Volver</button>
          <button type="submit" className={modo === 'cancelar' ? 'btn-peligro' : 'btn-primario'} disabled={enviando || !motivo.trim() || (modo === 'reprogramar' && !fh)}>
            {modo === 'reprogramar' ? 'Reprogramar' : 'Cancelar inspección'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** CUS-19 Consultar expediente y línea de tiempo + acciones del flujo según rol y estado */
export function ExpedientePage() {
  const id = Number(useParams().id);
  const { usuario, tieneRol } = useAuth();
  const exp = useAsync(() => expedientesApi.obtener(id), [id]);
  const linea = useAsync(() => expedientesApi.lineaTiempo(id), [id]);
  const [tab, setTab] = useState<Tab>('resumen');
  const [modal, setModal] = useState<ModalAbierto>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const recibir = useAccion();

  if (!exp.data && exp.loading) return <Cargando />;
  if (!exp.data) return <ErrorApi error={exp.error} />;
  const x = exp.data;
  const acciones = accionesDisponibles(x, usuario?.roles ?? [], usuario?.id);
  const esEvaluador = tieneRol('Evaluador') && x.idEvaluador === usuario?.id;
  const puedeVerificar = acciones.includes('verificarSubsanacion');
  const puedeSubsanar = acciones.includes('subsanar');

  const hecho = async (msg: string) => {
    setModal(null);
    setAviso(null);
    // El aviso se muestra cuando el expediente ya refleja el nuevo estado y sus acciones.
    await Promise.all([exp.recargar(), linea.recargar()]);
    setAviso(msg);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const props = { exp: x, onCerrar: () => setModal(null), onHecho: hecho };

  return (
    <>
      <Encabezado
        titulo={`Expediente ${x.numeroExpediente}`}
        cus="CUS-19"
        descripcion={<>{x.tipoSolicitud} · {x.establecimiento} ({x.sede}) · <EstadoBadge estado={x.estado} /></>}
      >
        {acciones.includes('recibir') && (
          <button
            type="button"
            className="btn-primario"
            disabled={recibir.enviando}
            onClick={async () => (await recibir.ejecutar(() => expedientesApi.recibir(id))) && hecho('Expediente recibido. Verifique la admisibilidad.')}
          >
            Recibir expediente
          </button>
        )}
        {acciones.filter(esAccionModal).map((a) => (
          <button key={a} type="button" className="btn-primario" title={FABRICA_ACCIONES[a].cus} onClick={() => setModal({ tipo: a })}>
            {FABRICA_ACCIONES[a].texto}
          </button>
        ))}
      </Encabezado>

      <FlujoEstados estado={x.estado} historial={x.historial.map((h) => h.estadoNuevo)} />
      <div style={{ height: 12 }} />
      {aviso && <Alerta tipo="ok">{aviso}</Alerta>}
      <ErrorApi error={recibir.error} />
      {puedeSubsanar && (
        <Alerta tipo="warn">
          Su expediente tiene observaciones pendientes. Revise la pestaña <button type="button" className="btn-link" onClick={() => setTab('observaciones')}>Observaciones</button> y subsánelas dentro del plazo.
        </Alerta>
      )}
      {puedeVerificar && (
        <Alerta tipo="info">
          Hay subsanaciones por verificar en <button type="button" className="btn-link" onClick={() => setTab('observaciones')}>Observaciones</button> (CUS-14).
        </Alerta>
      )}

      <Tabs
        tabs={[
          ['resumen', 'Resumen'],
          ['documentos', `Documentos (${x.documentos.length})`],
          ['observaciones', `Observaciones (${x.observaciones.length})`],
          ['inspecciones', `Inspecciones (${x.inspecciones.length})`],
          ['linea', 'Línea de tiempo'],
        ]}
        activa={tab}
        onCambio={setTab}
      />

      {tab === 'resumen' && (
        <>
          <Card titulo="Datos del expediente">
            <dl className="dl">
              <dt>Titular</dt><dd>{x.titular}</dd>
              <dt>Establecimiento</dt><dd><Link to={`/establecimientos/${x.idEstablecimiento}`}>{x.establecimiento}</Link> · {x.nombreTipoEstablecimiento}</dd>
              <dt>Sede</dt><dd>{x.sede}</dd>
              <dt>Procedimiento</dt><dd>{x.tipoSolicitud}{x.idAutorizacionAnterior ? ` (renueva la autorización #${x.idAutorizacionAnterior})` : ''}</dd>
              <dt>Presentado</dt><dd>{fechaHora(x.fechaPresentacion)}</dd>
              <dt>Plazo legal</dt><dd>{fecha(x.fechaVencimientoPlazo)} {x.diasRestantes != null && <Badge tono={x.diasRestantes < 0 ? 'error' : x.diasRestantes <= 5 ? 'warn' : 'neutral'}>{diasRestantesTexto(x.diasRestantes)}</Badge>}</dd>
              <dt>Evaluador</dt><dd>{x.evaluador ?? 'Sin asignar'}</dd>
              <dt>Catálogo aplicado</dt><dd>Versión {x.versionCatalogo}</dd>
            </dl>
          </Card>
          {x.informeTecnico && (
            <Card titulo="Informe técnico" acciones={<span className="cus">CUS-15</span>}>
              <dl className="dl">
                <dt>Conclusión</dt><dd><Badge tono={x.informeTecnico.conclusion === 'Favorable' ? 'ok' : 'error'}>{x.informeTecnico.conclusion}</Badge></dd>
                <dt>Resumen</dt><dd>{x.informeTecnico.resumen}</dd>
                {x.informeTecnico.recomendaciones && <><dt>Recomendaciones</dt><dd>{x.informeTecnico.recomendaciones}</dd></>}
                <dt>Evaluador</dt><dd>{x.informeTecnico.evaluador} · {fechaHora(x.informeTecnico.fecha)}</dd>
              </dl>
            </Card>
          )}
          {x.decision && (
            <Card titulo="Decisión administrativa" acciones={<span className="cus">CUS-16</span>}>
              <dl className="dl">
                <dt>Resultado</dt><dd><EstadoBadge estado={x.decision.resultado} /></dd>
                <dt>Resolución</dt><dd>{x.decision.numeroResolucion} {x.decision.resolucion && <> · <BotonDescarga doc={x.decision.resolucion} /></>}</dd>
                <dt>Fundamento</dt><dd>{x.decision.fundamento}</dd>
                <dt>Autoridad</dt><dd>{x.decision.autoridad} · {fechaHora(x.decision.fecha)}</dd>
              </dl>
            </Card>
          )}
          <Card titulo="Historial de estados" acciones={<span className="cus">RF-10</span>}>
            <div className="tabla-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>De</th><th>A</th><th>Usuario</th><th>Motivo</th></tr></thead>
                <tbody>
                  {x.historial.map((h, i) => (
                    <tr key={i}>
                      <td>{fechaHora(h.fecha)}</td>
                      <td>{h.estadoAnterior ? ETIQUETA_ESTADO[h.estadoAnterior] : '—'}</td>
                      <td>{ETIQUETA_ESTADO[h.estadoNuevo]}</td>
                      <td>{h.usuario}</td>
                      <td>{h.motivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {tab === 'documentos' && (
        <Card titulo="Documentos del expediente" acciones={<span className="cus">RF-16 a RF-18</span>}>
          <TablaDocumentos documentos={x.documentos} />
          {x.requisitos.some((r) => r.obligatorio && !x.documentos.some((d) => d.idRequisito === r.idRequisito)) && (
            <Alerta tipo="warn">Hay requisitos obligatorios sin documento.</Alerta>
          )}
        </Card>
      )}

      {tab === 'observaciones' && (
        <Card titulo="Observaciones y hallazgos" acciones={<span className="cus">CUS-12 a CUS-14</span>}>
          {!x.observaciones.length ? <Vacio>El expediente no tiene observaciones.</Vacio> : (
            x.observaciones.map((o) => (
              <div key={o.idObservacion} className="card" style={{ boxShadow: 'none' }}>
                <div className="encabezado" style={{ marginBottom: 4 }}>
                  <div>
                    <strong>{o.idObservacion}</strong> · {o.origen} · Severidad {o.severidad}{' '}
                    <Badge tono={TONO_OBSERVACION[o.estado]}>{ETIQUETA_OBSERVACION[o.estado]}</Badge>
                  </div>
                  <div className="acciones">
                    {puedeSubsanar && (o.estado === 'Pendiente' || o.estado === 'NoLevantada') && (
                      <button type="button" className="btn-primario btn-sm" onClick={() => setModal({ tipo: 'subsanar', obs: o })}>Subsanar</button>
                    )}
                    {puedeVerificar && o.estado === 'Subsanada' && (tieneRol('Evaluador') || o.origen === 'Inspeccion') && (
                      <button type="button" className="btn-primario btn-sm" onClick={() => setModal({ tipo: 'verificar', obs: o })}>Verificar</button>
                    )}
                  </div>
                </div>
                <p style={{ margin: '4px 0' }}>{o.descripcion}</p>
                <div className="muted">Registrada {fecha(o.fechaRegistro)} · Plazo {o.plazoDias} días (hasta {fecha(o.fechaLimite)})</div>
                {o.subsanacion && (
                  <div style={{ marginTop: 8, paddingLeft: 12, borderLeft: '3px solid var(--c-borde)' }}>
                    <strong>Subsanación</strong> ({fechaHora(o.subsanacion.fecha)}): {o.subsanacion.comentario}
                    <div className="chips" style={{ marginTop: 4 }}>{o.subsanacion.evidencias.map((d) => <BotonDescarga key={d.idDocumento} doc={d} />)}</div>
                  </div>
                )}
                {o.verificacion && (
                  <div style={{ marginTop: 8, paddingLeft: 12, borderLeft: '3px solid var(--c-borde)' }}>
                    <strong>Verificación</strong>: {o.verificacion.resultado === 'Levantada' ? 'levantada' : 'no levantada'} — {o.verificacion.comentario}
                    <span className="muted"> ({o.verificacion.usuario}, {fechaHora(o.verificacion.fecha)})</span>
                  </div>
                )}
              </div>
            ))
          )}
        </Card>
      )}

      {tab === 'inspecciones' && (
        <Card titulo="Inspecciones" acciones={<span className="cus">CUS-10 · CUS-11</span>}>
          {!x.inspecciones.length ? <Vacio>No se han programado inspecciones.</Vacio> : (
            <div className="tabla-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>Tipo</th><th>Inspectores</th><th>Estado</th><th>Conclusión / motivo</th><th /></tr></thead>
                <tbody>
                  {x.inspecciones.map((i) => (
                    <tr key={i.idInspeccion}>
                      <td>{fechaHora(i.fechaProgramada)}</td>
                      <td>{i.tipoInspeccion}</td>
                      <td>{i.inspectores.map((p) => p.nombre).join(', ')}</td>
                      <td>{ETIQUETA_INSPECCION[i.estado]}</td>
                      <td>{i.conclusion ?? i.motivo ?? '—'}</td>
                      <td>
                        <div className="acciones">
                          {tieneRol('Inspector', 'Evaluador', 'Autoridad', 'Administrador') && <Link to={`/inspecciones/${i.idInspeccion}`} className="btn btn-sm">Ver</Link>}
                          {esEvaluador && ['Programada', 'Reprogramada', 'NoRealizada'].includes(i.estado) && (
                            <>
                              <button type="button" className="btn-sm" onClick={() => setModal({ tipo: 'reprogramar', insp: i })}>Reprogramar</button>
                              <button type="button" className="btn-sm" onClick={() => setModal({ tipo: 'cancelar', insp: i })}>Cancelar</button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {x.inspecciones.some((i) => i.estado === 'NoRealizada') && esEvaluador && (
            <Alerta tipo="warn">Una inspección no se pudo realizar: reprográmela indicando el motivo.</Alerta>
          )}
        </Card>
      )}

      {tab === 'linea' && (
        <Card titulo="Línea de tiempo" acciones={<span className="cus">RF-35</span>}>
          <ErrorApi error={linea.error} />
          {linea.loading ? <Cargando /> : <LineaTiempo eventos={linea.data ?? []} />}
        </Card>
      )}

      {modal && esAccionModal(modal.tipo) && <ModalDeFabrica accion={modal.tipo} {...props} />}
      {modal?.tipo === 'subsanar' && <ModalSubsanar {...props} obs={modal.obs} />}
      {modal?.tipo === 'verificar' && <ModalVerificar obs={modal.obs} onCerrar={props.onCerrar} onHecho={hecho} />}
      {(modal?.tipo === 'reprogramar' || modal?.tipo === 'cancelar') && <ModalInspeccion insp={modal.insp} modo={modal.tipo} onCerrar={props.onCerrar} onHecho={hecho} />}
    </>
  );
}
