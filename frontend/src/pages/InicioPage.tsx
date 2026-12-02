import { Link } from 'react-router-dom';
import { autorizacionesApi, documentosApi, expedientesApi, inspeccionesApi, titularesApi } from '../api/services';
import type { ExpedienteResumen } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Alerta, Card, Cargando, EstadoBadge } from '../components/ui';
import { ETIQUETA_AUTORIZACION } from '../domain/estados';
import { diasRestantesTexto, fecha, fechaHora } from '../domain/formato';
import { ETIQUETA_ROL } from '../domain/roles';
import { useAsync } from '../hooks/useAsync';

/** Panel de inicio con los pendientes y alertas de cada rol (RF-19, RF-33, RF-36). */
export function InicioPage() {
  const { usuario, tieneRol } = useAuth();
  const esTitular = tieneRol('Titular');
  const esBandeja = tieneRol('MesaPartes', 'Evaluador', 'Autoridad');
  const esInspector = tieneRol('Inspector');

  const { data, loading } = useAsync(async () => {
    const [titular, solicitudes, bandeja, inspecciones, autAlertas, docAlertas] = await Promise.all([
      esTitular ? titularesApi.miTitular().catch(() => null) : null,
      esTitular ? expedientesApi.mias() : null,
      esBandeja ? expedientesApi.bandeja() : null,
      esInspector ? inspeccionesApi.mias() : null,
      tieneRol('Titular', 'Autoridad', 'Administrador', 'Evaluador') ? autorizacionesApi.alertas(90) : null,
      tieneRol('Titular', 'Evaluador', 'Administrador') ? documentosApi.alertas(30) : null,
    ]);
    return { titular, solicitudes, bandeja, inspecciones, autAlertas, docAlertas };
  }, [usuario?.id]);

  if (!usuario) return null;
  if (loading || !data) return <Cargando />;

  const lista: ExpedienteResumen[] = data.solicitudes ?? data.bandeja ?? [];
  const observados = lista.filter((x) => x.estado === 'Observado').length;
  const porVencer = lista.filter((x) => x.diasRestantes != null && x.diasRestantes <= 5).length;
  const pendientesInsp = data.inspecciones?.filter((i) => i.estado === 'Programada' || i.estado === 'Reprogramada') ?? [];

  return (
    <>
      <div className="encabezado">
        <div>
          <h1>Hola, {usuario.nombre.split(' (')[0]}</h1>
          <p>{usuario.roles.map((r) => ETIQUETA_ROL[r]).join(' · ')}</p>
        </div>
      </div>

      {esTitular && !data.titular && (
        <Alerta tipo="warn">
          Para presentar solicitudes primero registre sus datos de titular. <Link to="/titular">Registrar ahora</Link>
        </Alerta>
      )}

      <div className="kpis">
        {esTitular && (
          <>
            <Link className="kpi" to="/solicitudes">
              <div className="valor">{lista.filter((x) => !['Aprobado', 'Denegado'].includes(x.estado)).length}</div>
              <div className="etiqueta">Solicitudes en trámite</div>
            </Link>
            <Link className="kpi" to="/solicitudes">
              <div className="valor">{observados}</div>
              <div className="etiqueta">Con observaciones por subsanar</div>
            </Link>
          </>
        )}
        {esBandeja && (
          <>
            <Link className="kpi" to="/bandeja">
              <div className="valor">{lista.filter((x) => !['Aprobado', 'Denegado'].includes(x.estado)).length}</div>
              <div className="etiqueta">Expedientes en mi bandeja</div>
            </Link>
            <Link className="kpi" to="/bandeja?soloVencidos=true">
              <div className="valor">{porVencer}</div>
              <div className="etiqueta">Plazo vencido o por vencer (≤ 5 días)</div>
            </Link>
          </>
        )}
        {esInspector && (
          <Link className="kpi" to="/inspecciones">
            <div className="valor">{pendientesInsp.length}</div>
            <div className="etiqueta">Inspecciones pendientes</div>
          </Link>
        )}
        {data.autAlertas && (
          <Link className="kpi" to={esTitular ? '/autorizaciones/mias' : '/autorizaciones'}>
            <div className="valor">{data.autAlertas.length}</div>
            <div className="etiqueta">Autorizaciones por vencer (90 días)</div>
          </Link>
        )}
      </div>

      {data.autAlertas && data.autAlertas.length > 0 && (
        <Card titulo="Autorizaciones próximas a vencer">
          <div className="tabla-wrap">
            <table>
              <thead>
                <tr><th>N.° autorización</th><th>Establecimiento</th><th>Vence</th><th>Estado</th>{esTitular && <th />}</tr>
              </thead>
              <tbody>
                {data.autAlertas.map((a) => (
                  <tr key={a.idAutorizacion}>
                    <td>{a.numeroAutorizacion}</td>
                    <td>{a.establecimiento} – {a.sede}</td>
                    <td>{fecha(a.fechaVencimiento)} ({diasRestantesTexto(a.diasParaVencer)})</td>
                    <td>{ETIQUETA_AUTORIZACION[a.estado]}</td>
                    {esTitular && (
                      <td><Link to={`/solicitudes/nueva?renovar=${a.idAutorizacion}`}>Solicitar renovación</Link></td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {data.docAlertas && data.docAlertas.length > 0 && (
        <Card titulo="Documentos vencidos o por vencer">
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Documento</th><th>Expediente</th><th>Vence</th></tr></thead>
              <tbody>
                {data.docAlertas.map((d) => (
                  <tr key={d.idDocumento}>
                    <td>{d.nombreRequisito ?? d.nombreArchivo}</td>
                    <td>{d.numeroExpediente} · {d.establecimiento}</td>
                    <td>{fecha(d.fechaVencimiento)} ({diasRestantesTexto(d.diasParaVencer)})</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {pendientesInsp.length > 0 && (
        <Card titulo="Próximas inspecciones">
          <ul>
            {pendientesInsp.map((i) => (
              <li key={i.idInspeccion}>
                <Link to={`/inspecciones/${i.idInspeccion}`}>{fechaHora(i.fechaProgramada)} — {i.establecimiento}</Link> ({i.direccionSede})
              </li>
            ))}
          </ul>
        </Card>
      )}

      {lista.length > 0 && (
        <Card titulo={esTitular ? 'Mis últimas solicitudes' : 'Expedientes con plazo más próximo'}>
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Expediente</th><th>Establecimiento</th><th>Estado</th><th>Plazo</th></tr></thead>
              <tbody>
                {lista.slice(0, 5).map((x) => (
                  <tr key={x.idSolicitud}>
                    <td><Link to={`/expedientes/${x.idSolicitud}`}>{x.numeroExpediente}</Link></td>
                    <td>{x.establecimiento}</td>
                    <td><EstadoBadge estado={x.estado} /></td>
                    <td>{diasRestantesTexto(x.diasRestantes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </>
  );
}
