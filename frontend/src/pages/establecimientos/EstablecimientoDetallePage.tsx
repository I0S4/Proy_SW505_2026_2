import { useState, type FormEvent } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { catalogosApi, establecimientosApi } from '../../api/services';
import type { CambioDatosCrear, CampoCambio, SedeGuardar } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { LineaTiempo } from '../../components/LineaTiempo';
import { Alerta, Campo, Card, Cargando, Encabezado, ErrorApi, Modal, Tabs, Vacio } from '../../components/ui';
import { fechaHora } from '../../domain/formato';
import { useAccion, useAsync } from '../../hooks/useAsync';
import { erroresSede, FormSede } from './EstablecimientoFormPage';
import { EstadoEstablecimientoBadge } from './EstablecimientosPages';

const CAMPOS: Record<CampoCambio, string> = {
  titular: 'Titular (razón social)',
  direccion: 'Dirección de la sede principal',
  directorMedico: 'Director médico',
  servicios: 'Servicios',
  categoria: 'Tipo / categoría',
};

/** CUS-18 Registrar cambio de datos (RF-34) */
function ModalCambio({ idEst, onCerrar, onHecho }: { idEst: number; onCerrar: () => void; onHecho: () => void }) {
  const tipos = useAsync(() => catalogosApi.tiposEstablecimiento(), []);
  const [c, setC] = useState<CambioDatosCrear>({ campo: 'direccion', valorNuevo: '', sustento: '' });
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (await ejecutar(() => establecimientosApi.registrarCambio(idEst, c))) onHecho();
  };
  return (
    <Modal titulo="Comunicar cambio de datos" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar} className="grid">
        <Campo etiqueta="Dato que cambia" requerido>
          {(id) => (
            <select id={id} value={c.campo} onChange={(e) => setC({ ...c, campo: e.target.value as CampoCambio, valorNuevo: '' })}>
              {Object.entries(CAMPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          )}
        </Campo>
        <Campo etiqueta="Nuevo valor" requerido ayuda={c.campo === 'servicios' ? 'Separe los servicios con comas.' : undefined}>
          {(id) =>
            c.campo === 'categoria' ? (
              <select id={id} value={c.valorNuevo} onChange={(e) => setC({ ...c, valorNuevo: e.target.value })}>
                <option value="">Seleccione…</option>
                {tipos.data?.map((t) => <option key={t.idTipoEst} value={t.nombreTipo}>{t.nombreTipo}</option>)}
              </select>
            ) : (
              <input id={id} value={c.valorNuevo} onChange={(e) => setC({ ...c, valorNuevo: e.target.value })} />
            )
          }
        </Campo>
        <Campo etiqueta="Sustento" requerido ayuda="Explique el motivo del cambio. El valor anterior queda en el historial.">
          {(id) => <textarea id={id} value={c.sustento} onChange={(e) => setC({ ...c, sustento: e.target.value })} />}
        </Campo>
        {(c.campo === 'servicios' || c.campo === 'categoria') && (
          <Alerta tipo="warn">Agregar servicios o cambiar de categoría puede requerir un trámite de modificación con nueva evaluación.</Alerta>
        )}
        <div className="acciones derecha">
          <button type="button" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn-primario" disabled={enviando || !c.valorNuevo.trim() || !c.sustento.trim()}>Registrar cambio</button>
        </div>
      </form>
    </Modal>
  );
}

function ModalSede({ idEst, onCerrar, onHecho }: { idEst: number; onCerrar: () => void; onHecho: () => void }) {
  const [s, setS] = useState<SedeGuardar>({ nombre: '', direccion: '', departamento: 'Lima', provincia: 'Lima', distrito: '', ubigeo: '' });
  const [errores, setErrores] = useState<Record<string, string | undefined>>({});
  const { enviando, error, ejecutar } = useAccion();
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const errs = erroresSede(s);
    setErrores(errs);
    if (Object.keys(errs).length) return;
    if (await ejecutar(() => establecimientosApi.agregarSede(idEst, s))) onHecho();
  };
  return (
    <Modal titulo="Agregar sede" onCerrar={onCerrar}>
      <ErrorApi error={error} />
      <form onSubmit={enviar}>
        <FormSede sede={s} onCambio={setS} errores={errores} />
        <div className="acciones derecha" style={{ marginTop: 12 }}>
          <button type="button" onClick={onCerrar}>Cancelar</button>
          <button type="submit" className="btn-primario" disabled={enviando}>Agregar</button>
        </div>
      </form>
    </Modal>
  );
}

export function EstablecimientoDetallePage() {
  const id = Number(useParams().id);
  const loc = useLocation();
  const { tieneRol } = useAuth();
  const esTitular = tieneRol('Titular');
  const [tab, setTab] = useState<'datos' | 'historial' | 'linea'>('datos');
  const [modal, setModal] = useState<'cambio' | 'sede' | null>(null);
  const [aviso, setAviso] = useState<string | null>((loc.state as { creado?: boolean } | null)?.creado ? 'Establecimiento registrado. Ya puede presentar su solicitud de autorización.' : null);
  const est = useAsync(() => establecimientosApi.obtener(id), [id]);
  const hist = useAsync(() => establecimientosApi.historial(id), [id]);
  const linea = useAsync(() => establecimientosApi.lineaTiempo(id), [id]);

  if (est.loading) return <Cargando />;
  if (!est.data) return <ErrorApi error={est.error} />;
  const e = est.data;

  const recargar = (msg: string) => {
    setModal(null);
    setAviso(msg);
    void est.recargar();
    void hist.recargar();
    void linea.recargar();
  };

  return (
    <>
      <Encabezado titulo={e.nombreEstablecimiento} descripcion={<>{e.nombreTipo} · Categoría {e.nombreCategoria} · <EstadoEstablecimientoBadge estado={e.estado} /></>}>
        {esTitular && (
          <>
            <button type="button" onClick={() => setModal('cambio')}>Comunicar cambio</button>
            <Link className="btn btn-primario" to={`/solicitudes/nueva?establecimiento=${e.idEstablecimiento}`}>Nueva solicitud</Link>
          </>
        )}
      </Encabezado>
      {aviso && <Alerta tipo="ok">{aviso}</Alerta>}
      <Tabs tabs={[['datos', 'Datos y sedes'], ['historial', 'Historial de cambios'], ['linea', 'Línea de tiempo']]} activa={tab} onCambio={setTab} />

      {tab === 'datos' && (
        <>
          <Card titulo="Datos generales">
            <dl className="dl">
              <dt>Titular</dt><dd>{e.razonSocialTitular} (RUC {e.rucTitular})</dd>
              <dt>Código RENIPRESS</dt><dd>{e.codigoIpress ?? '—'}</dd>
              <dt>Director médico</dt><dd>{e.directorMedico.nombres} · CMP {e.directorMedico.numeroColegiatura}</dd>
              <dt>Servicios</dt><dd><div className="chips">{e.servicios.map((s) => <span key={s} className="chip">{s}</span>)}</div></dd>
              <dt>Contacto</dt><dd>{[e.telefono, e.email].filter(Boolean).join(' · ') || '—'}</dd>
              <dt>Horario</dt><dd>{e.horarioAtencion ?? '—'}</dd>
            </dl>
          </Card>
          <Card titulo="Sedes" acciones={esTitular && <button type="button" className="btn-sm" onClick={() => setModal('sede')}>+ Agregar sede</button>}>
            <div className="tabla-wrap">
              <table>
                <thead><tr><th>Sede</th><th>Dirección</th><th>Ubigeo</th><th>Autoridad competente</th></tr></thead>
                <tbody>
                  {e.sedes.map((s) => (
                    <tr key={s.idSede}>
                      <td>{s.nombre}</td>
                      <td>{s.direccion}, {s.distrito}, {s.provincia}, {s.departamento}</td>
                      <td>{s.ubigeo}</td>
                      <td>{s.autoridadCompetente}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}

      {tab === 'historial' && (
        <Card titulo="Historial de cambios" acciones={<span className="cus">CUS-18 · RF-34</span>}>
          <ErrorApi error={hist.error} />
          {hist.loading ? <Cargando /> : !hist.data?.length ? <Vacio>No hay cambios registrados.</Vacio> : (
            <div className="tabla-wrap">
              <table>
                <thead><tr><th>Fecha</th><th>Dato</th><th>Valor anterior</th><th>Valor nuevo</th><th>Sustento</th><th>Usuario</th></tr></thead>
                <tbody>
                  {hist.data.map((c) => (
                    <tr key={c.idCambio}>
                      <td>{fechaHora(c.fecha)}</td><td>{CAMPOS[c.campo]}</td><td>{c.valorAnterior}</td><td>{c.valorNuevo}</td><td>{c.sustento}</td><td>{c.usuario}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}

      {tab === 'linea' && (
        <Card titulo="Línea de tiempo del establecimiento" acciones={<span className="cus">RF-35</span>}>
          <ErrorApi error={linea.error} />
          {linea.loading ? <Cargando /> : <LineaTiempo eventos={linea.data ?? []} />}
        </Card>
      )}

      {modal === 'cambio' && <ModalCambio idEst={id} onCerrar={() => setModal(null)} onHecho={() => recargar('Cambio registrado. El valor anterior se conserva en el historial.')} />}
      {modal === 'sede' && <ModalSede idEst={id} onCerrar={() => setModal(null)} onHecho={() => recargar('Sede agregada.')} />}
    </>
  );
}
