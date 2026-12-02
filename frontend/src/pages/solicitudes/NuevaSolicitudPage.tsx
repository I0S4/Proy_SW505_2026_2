import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { autorizacionesApi, catalogosApi, establecimientosApi, expedientesApi, titularesApi } from '../../api/services';
import type { DocumentoMeta, Requisito, SolicitudCreada } from '../../api/types';
import { Alerta, Campo, Card, Cargando, Encabezado, ErrorApi, SelectorArchivo, Vacio } from '../../components/ui';
import { ETIQUETA_AUTORIZACION } from '../../domain/estados';
import { fecha, hoyIso, tamano } from '../../domain/formato';
import { MAX_FILE_MB, requisitosFaltantes } from '../../domain/validacion';
import { useAccion, useAsync } from '../../hooks/useAsync';

const TIPOS_DOC = ['Certificado', 'Plano', 'Fotografía', 'Informe', 'Resolución', 'Declaración jurada', 'Otro'];

interface Adjunto {
  archivo: File;
  meta: Omit<DocumentoMeta, 'idRequisito'>;
}

function tipoSugerido(r: Requisito): string {
  const n = r.nombreRequisito.toLowerCase();
  if (n.includes('plano')) return 'Plano';
  if (n.includes('fotograf')) return 'Fotografía';
  if (n.includes('autorización') || n.includes('resolución')) return 'Resolución';
  if (n.includes('declaración')) return 'Declaración jurada';
  return 'Certificado';
}

/** CUS-06 Registrar solicitud · CUS-17 Solicitar renovación (RF-07, RF-08, RF-12, RF-16) */
export function NuevaSolicitudPage() {
  const [params] = useSearchParams();
  const idRenovar = Number(params.get('renovar')) || null;
  const idEstParam = Number(params.get('establecimiento')) || 0;

  const base = useAsync(async () => {
    const [titular, establecimientos, tiposSolicitud, autorizaciones] = await Promise.all([
      titularesApi.miTitular().catch(() => null),
      establecimientosApi.mios(),
      catalogosApi.tiposSolicitud(),
      autorizacionesApi.mias(),
    ]);
    return { titular, establecimientos, tiposSolicitud, autorizaciones };
  }, []);

  const [paso, setPaso] = useState(1);
  const [idEst, setIdEst] = useState(idEstParam);
  const [idSede, setIdSede] = useState(0);
  const [idTipoSol, setIdTipoSol] = useState(0);
  const [idAutAnterior, setIdAutAnterior] = useState<number | null>(idRenovar);
  const [adjuntos, setAdjuntos] = useState<Map<number, Adjunto>>(new Map());
  const [erroresArchivo, setErroresArchivo] = useState<Record<number, string | null>>({});
  const [mostrarFaltantes, setMostrarFaltantes] = useState(false);
  const [creada, setCreada] = useState<SolicitudCreada | null>(null);
  const { enviando, error, ejecutar } = useAccion();

  const est = base.data?.establecimientos.find((e) => e.idEstablecimiento === idEst);
  const tipoSol = base.data?.tiposSolicitud.find((t) => t.idTipoSolicitud === idTipoSol);
  const esRenovacion = tipoSol?.codigo === 'RENOVACION';
  const autorizacionesEst = (base.data?.autorizaciones ?? []).filter((a) => a.idEstablecimiento === idEst && a.estado !== 'SinEfecto');

  // Renovación iniciada desde una alerta (CUS-17): se preseleccionan establecimiento, sede y procedimiento.
  useEffect(() => {
    if (!base.data || !idRenovar) return;
    const a = base.data.autorizaciones.find((x) => x.idAutorizacion === idRenovar);
    const ren = base.data.tiposSolicitud.find((t) => t.codigo === 'RENOVACION');
    if (a && ren) {
      setIdEst(a.idEstablecimiento);
      setIdSede(a.idSede);
      setIdTipoSol(ren.idTipoSolicitud);
    }
  }, [base.data, idRenovar]);

  useEffect(() => {
    if (est && est.sedes.length === 1) setIdSede(est.sedes[0].idSede);
  }, [est]);

  // RF-08: requisitos del catálogo vigente para el tipo de establecimiento y procedimiento.
  const reqs = useAsync(
    () => (est && idTipoSol ? catalogosApi.requisitos(est.idTipoEst, idTipoSol) : Promise.resolve([] as Requisito[])),
    [est?.idTipoEst, idTipoSol],
  );
  useEffect(() => setAdjuntos(new Map()), [est?.idTipoEst, idTipoSol]);

  const faltantes = useMemo(() => requisitosFaltantes(reqs.data ?? [], adjuntos), [reqs.data, adjuntos]);
  const faltanMetadatos = useMemo(
    () =>
      (reqs.data ?? []).filter((r) => {
        const a = adjuntos.get(r.idRequisito);
        return a && (!a.meta.emisor.trim() || !a.meta.fechaEmision || (r.tieneVigencia && !a.meta.fechaVencimiento));
      }),
    [reqs.data, adjuntos],
  );

  if (base.loading) return <Cargando />;
  if (base.error || !base.data) return <ErrorApi error={base.error} />;
  if (!base.data.titular) {
    return (
      <>
        <Encabezado titulo="Nueva solicitud" cus="CUS-06" />
        <Alerta tipo="warn">Primero registre sus datos de titular. <Link to="/titular">Registrar titular</Link></Alerta>
      </>
    );
  }
  if (!base.data.establecimientos.length) {
    return (
      <>
        <Encabezado titulo="Nueva solicitud" cus="CUS-06" />
        <Alerta tipo="warn">
          La solicitud requiere un establecimiento con su sede registrada. <Link to="/establecimientos/nuevo">Registrar establecimiento</Link>
        </Alerta>
      </>
    );
  }

  if (creada) {
    return (
      <>
        <Encabezado titulo="Solicitud registrada" cus="CUS-06" />
        <Card>
          <Alerta tipo="ok">
            Se generó el expediente <strong>{creada.numeroExpediente}</strong> con estado "Registrado". Le enviamos una notificación a su correo.
          </Alerta>
          <p>Mesa de partes verificará la admisibilidad. Puede seguir el avance en la línea de tiempo del expediente.</p>
          <div className="acciones">
            <Link className="btn btn-primario" to={`/expedientes/${creada.idSolicitud}`}>Ver expediente</Link>
            <Link className="btn" to="/solicitudes">Mis solicitudes</Link>
          </div>
        </Card>
      </>
    );
  }

  const paso1Valido = !!est && !!idSede && !!idTipoSol && (!esRenovacion || !!idAutAnterior);

  const setAdjunto = (r: Requisito, archivo: File | null) =>
    setAdjuntos((prev) => {
      const m = new Map(prev);
      if (!archivo) m.delete(r.idRequisito);
      else
        m.set(r.idRequisito, {
          archivo,
          meta: prev.get(r.idRequisito)?.meta ?? { tipoDocumento: tipoSugerido(r), emisor: '', fechaEmision: '', fechaVencimiento: null },
        });
      return m;
    });
  const setMeta = (idReq: number, k: keyof Adjunto['meta'], v: string) =>
    setAdjuntos((prev) => {
      const m = new Map(prev);
      const a = m.get(idReq);
      if (a) m.set(idReq, { ...a, meta: { ...a.meta, [k]: v || null } as Adjunto['meta'] });
      return m;
    });

  const irAConfirmar = () => {
    setMostrarFaltantes(true);
    if (!faltantes.length && !faltanMetadatos.length) setPaso(3); // CUS-06 4a
  };

  const enviar = async () => {
    const reqsList = reqs.data ?? [];
    const orden = reqsList.filter((r) => adjuntos.has(r.idRequisito));
    const documentos: DocumentoMeta[] = orden.map((r) => {
      const a = adjuntos.get(r.idRequisito)!;
      return { idRequisito: r.idRequisito, ...a.meta, emisor: a.meta.emisor.trim() };
    });
    const archivos = orden.map((r) => adjuntos.get(r.idRequisito)!.archivo);
    const r = await ejecutar(() =>
      expedientesApi.registrar(
        { idEstablecimiento: idEst, idSede, idTipoSolicitud: idTipoSol, idAutorizacionAnterior: esRenovacion ? idAutAnterior : null, documentos },
        archivos,
      ),
    );
    if (r) setCreada(r);
  };

  return (
    <>
      <Encabezado
        titulo={esRenovacion ? 'Solicitar renovación' : 'Nueva solicitud'}
        cus={esRenovacion ? 'CUS-17' : 'CUS-06'}
        descripcion="Presente su solicitud con los documentos que exige el catálogo vigente."
      />
      <ol className="pasos">
        {['1. Procedimiento', '2. Documentos', '3. Confirmar envío'].map((t, i) => (
          <li key={t} className={paso === i + 1 ? 'activo' : paso > i + 1 ? 'hecho' : ''} aria-current={paso === i + 1 ? 'step' : undefined}>{t}</li>
        ))}
      </ol>
      <ErrorApi error={error} />

      {paso === 1 && (
        <Card titulo="Establecimiento, sede y procedimiento">
          <div className="grid grid-3">
            <Campo etiqueta="Establecimiento" requerido>
              {(id) => (
                <select id={id} value={idEst} onChange={(e) => { setIdEst(Number(e.target.value)); setIdSede(0); setIdAutAnterior(null); }}>
                  <option value={0}>Seleccione…</option>
                  {base.data!.establecimientos.map((e) => <option key={e.idEstablecimiento} value={e.idEstablecimiento}>{e.nombreEstablecimiento}</option>)}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Sede" requerido>
              {(id) => (
                <select id={id} value={idSede} onChange={(e) => setIdSede(Number(e.target.value))} disabled={!est}>
                  <option value={0}>Seleccione…</option>
                  {est?.sedes.map((s) => <option key={s.idSede} value={s.idSede}>{s.nombre} – {s.distrito}</option>)}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Procedimiento" requerido>
              {(id) => (
                <select id={id} value={idTipoSol} onChange={(e) => setIdTipoSol(Number(e.target.value))}>
                  <option value={0}>Seleccione…</option>
                  {base.data!.tiposSolicitud.map((t) => <option key={t.idTipoSolicitud} value={t.idTipoSolicitud}>{t.nombre} (plazo {t.plazoLegal} días)</option>)}
                </select>
              )}
            </Campo>
            {esRenovacion && (
              <Campo etiqueta="Autorización que se renueva" requerido className="span-todo" ayuda="RF-12: la renovación queda vinculada a la autorización anterior.">
                {(id) =>
                  autorizacionesEst.length ? (
                    <select id={id} value={idAutAnterior ?? 0} onChange={(e) => setIdAutAnterior(Number(e.target.value) || null)}>
                      <option value={0}>Seleccione…</option>
                      {autorizacionesEst.map((a) => (
                        <option key={a.idAutorizacion} value={a.idAutorizacion}>
                          {a.numeroAutorizacion} · {a.sede} · vence {fecha(a.fechaVencimiento)} ({ETIQUETA_AUTORIZACION[a.estado]})
                        </option>
                      ))}
                    </select>
                  ) : (
                    <Alerta tipo="warn">Este establecimiento no tiene autorizaciones que se puedan renovar.</Alerta>
                  )
                }
              </Campo>
            )}
          </div>
          <div className="acciones derecha" style={{ marginTop: 16 }}>
            <button type="button" className="btn-primario" disabled={!paso1Valido} onClick={() => setPaso(2)}>Continuar</button>
          </div>
        </Card>
      )}

      {paso === 2 && (
        <Card titulo={`Requisitos para ${est?.nombreTipo} · ${tipoSol?.nombre}`}>
          <p className="muted">
            Formatos según el catálogo; tamaño máximo {MAX_FILE_MB} MB por archivo. Los marcados con * son obligatorios.
          </p>
          {mostrarFaltantes && faltantes.length > 0 && (
            <Alerta tipo="error">
              No puede enviar la solicitud: falta adjuntar
              <ul>{faltantes.map((f) => <li key={f.idRequisito}>{f.nombreRequisito}</li>)}</ul>
            </Alerta>
          )}
          {mostrarFaltantes && faltanMetadatos.length > 0 && (
            <Alerta tipo="error">
              Complete emisor, fecha de emisión y vencimiento de:
              <ul>{faltanMetadatos.map((f) => <li key={f.idRequisito}>{f.nombreRequisito}</li>)}</ul>
            </Alerta>
          )}
          {reqs.loading ? <Cargando /> : !reqs.data?.length ? <Vacio>El catálogo no tiene requisitos para esta combinación.</Vacio> : (
            reqs.data.map((r) => {
              const a = adjuntos.get(r.idRequisito);
              const falta = mostrarFaltantes && r.obligatorio && !a;
              return (
                <fieldset key={r.idRequisito} style={{ border: `1px solid ${falta ? 'var(--c-error)' : 'var(--c-borde)'}`, borderRadius: 6, padding: 12, marginBottom: 12 }}>
                  <legend className={r.obligatorio ? 'req' : undefined} style={{ fontWeight: 600 }}>{r.nombreRequisito}</legend>
                  {r.descripcion && <p className="muted" style={{ marginBottom: 6 }}>{r.descripcion}{r.baseLegal && ` (${r.baseLegal})`}</p>}
                  <div className="grid grid-2">
                    <Campo etiqueta={`Archivo (${r.formatos.map((f) => '.' + f).join(', ')})`} requerido={r.obligatorio} error={erroresArchivo[r.idRequisito]}>
                      {(id, aria) => (
                        <SelectorArchivo
                          id={id}
                          {...aria}
                          formatos={r.formatos}
                          archivos={a ? [a.archivo] : []}
                          onCambio={(fs) => setAdjunto(r, fs[0] ?? null)}
                          onError={(m) => setErroresArchivo((p) => ({ ...p, [r.idRequisito]: m }))}
                        />
                      )}
                    </Campo>
                    {a && (
                      <div className="grid grid-2">
                        <Campo etiqueta="Tipo de documento" requerido>
                          {(id) => (
                            <select id={id} value={a.meta.tipoDocumento} onChange={(e) => setMeta(r.idRequisito, 'tipoDocumento', e.target.value)}>
                              {TIPOS_DOC.map((t) => <option key={t}>{t}</option>)}
                            </select>
                          )}
                        </Campo>
                        <Campo etiqueta="Emisor" requerido>
                          {(id) => <input id={id} value={a.meta.emisor} onChange={(e) => setMeta(r.idRequisito, 'emisor', e.target.value)} placeholder="Entidad que lo emite" />}
                        </Campo>
                        <Campo etiqueta="Fecha de emisión" requerido>
                          {(id) => <input id={id} type="date" max={hoyIso()} value={a.meta.fechaEmision} onChange={(e) => setMeta(r.idRequisito, 'fechaEmision', e.target.value)} />}
                        </Campo>
                        {r.tieneVigencia && (
                          <Campo etiqueta="Fecha de vencimiento" requerido>
                            {(id) => <input id={id} type="date" min={hoyIso()} value={a.meta.fechaVencimiento ?? ''} onChange={(e) => setMeta(r.idRequisito, 'fechaVencimiento', e.target.value)} />}
                          </Campo>
                        )}
                      </div>
                    )}
                  </div>
                </fieldset>
              );
            })
          )}
          <div className="acciones derecha">
            <button type="button" onClick={() => setPaso(1)}>Atrás</button>
            <button type="button" className="btn-primario" onClick={irAConfirmar} disabled={reqs.loading}>Revisar y confirmar</button>
          </div>
        </Card>
      )}

      {paso === 3 && (
        <Card titulo="Confirmar envío">
          <dl className="dl" style={{ marginBottom: 16 }}>
            <dt>Establecimiento</dt><dd>{est?.nombreEstablecimiento}</dd>
            <dt>Sede</dt><dd>{est?.sedes.find((s) => s.idSede === idSede)?.nombre}</dd>
            <dt>Procedimiento</dt><dd>{tipoSol?.nombre}</dd>
            {esRenovacion && <><dt>Renueva</dt><dd>{autorizacionesEst.find((a) => a.idAutorizacion === idAutAnterior)?.numeroAutorizacion}</dd></>}
          </dl>
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Requisito</th><th>Archivo</th><th>Emisor</th><th>Vence</th></tr></thead>
              <tbody>
                {(reqs.data ?? []).filter((r) => adjuntos.has(r.idRequisito)).map((r) => {
                  const a = adjuntos.get(r.idRequisito)!;
                  return (
                    <tr key={r.idRequisito}>
                      <td>{r.nombreRequisito}</td>
                      <td>{a.archivo.name} <span className="muted">({tamano(a.archivo.size)})</span></td>
                      <td>{a.meta.emisor}</td>
                      <td>{fecha(a.meta.fechaVencimiento)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted" style={{ marginTop: 12 }}>
            Declaro que la información y los documentos presentados son verdaderos. Al enviar se generará el número de expediente.
          </p>
          <div className="acciones derecha">
            <button type="button" onClick={() => setPaso(2)} disabled={enviando}>Atrás</button>
            <button type="button" className="btn-primario" onClick={enviar} disabled={enviando}>{enviando ? 'Enviando…' : 'Confirmar y enviar'}</button>
          </div>
        </Card>
      )}
    </>
  );
}
