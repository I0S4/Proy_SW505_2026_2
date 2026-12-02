import { Link } from 'react-router-dom';
import { expedientesApi } from '../../api/services';
import { Card, Cargando, Encabezado, ErrorApi, EstadoBadge, Vacio } from '../../components/ui';
import { fecha } from '../../domain/formato';
import { useAsync } from '../../hooks/useAsync';

/** Solicitudes del titular (CUS-19 desde el lado del titular) */
export function MisSolicitudesPage() {
  const { data, loading, error } = useAsync(() => expedientesApi.mias(), []);
  return (
    <>
      <Encabezado titulo="Mis solicitudes" cus="CUS-19">
        <Link to="/solicitudes/nueva" className="btn btn-primario">+ Nueva solicitud</Link>
      </Encabezado>
      <ErrorApi error={error} />
      <Card>
        {loading ? <Cargando /> : !data?.length ? <Vacio>Aún no ha presentado solicitudes.</Vacio> : (
          <div className="tabla-wrap">
            <table>
              <thead><tr><th>Expediente</th><th>Procedimiento</th><th>Establecimiento / sede</th><th>Presentado</th><th>Estado</th><th /></tr></thead>
              <tbody>
                {data.map((x) => (
                  <tr key={x.idSolicitud}>
                    <td><Link to={`/expedientes/${x.idSolicitud}`}>{x.numeroExpediente}</Link></td>
                    <td>{x.tipoSolicitud}</td>
                    <td>{x.establecimiento}<br /><span className="muted">{x.sede}</span></td>
                    <td>{fecha(x.fechaPresentacion)}</td>
                    <td><EstadoBadge estado={x.estado} /></td>
                    <td>{x.estado === 'Observado' && <Link to={`/expedientes/${x.idSolicitud}`} className="btn btn-sm">Subsanar</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
