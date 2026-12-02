import { useState } from 'react';
import { Link } from 'react-router-dom';
import { autorizacionesApi } from '../../api/services';
import type { Autorizacion, EstadoAutorizacion } from '../../api/types';
import { Badge, Campo, Card, Cargando, Encabezado, ErrorApi, Vacio } from '../../components/ui';
import { ETIQUETA_AUTORIZACION, TONO_AUTORIZACION } from '../../domain/estados';
import { diasRestantesTexto, fecha } from '../../domain/formato';
import { useAsync } from '../../hooks/useAsync';

function Tabla({ items, renovar }: { items: Autorizacion[]; renovar?: boolean }) {
  if (!items.length) return <Vacio>No hay autorizaciones.</Vacio>;
  return (
    <div className="tabla-wrap">
      <table>
        <thead>
          <tr><th>N.° autorización</th><th>Establecimiento / sede</th><th>Resolución</th><th>Emisión</th><th>Vencimiento</th><th>Servicios</th><th>Estado</th>{renovar && <th />}</tr>
        </thead>
        <tbody>
          {items.map((a) => (
            <tr key={a.idAutorizacion}>
              <td>{a.numeroAutorizacion}</td>
              <td><Link to={`/establecimientos/${a.idEstablecimiento}`}>{a.establecimiento}</Link><br /><span className="muted">{a.sede}</span></td>
              <td>{a.numeroResolucion}</td>
              <td>{fecha(a.fechaEmision)}</td>
              <td>{fecha(a.fechaVencimiento)}{a.estado !== 'SinEfecto' && <><br /><span className="muted">{diasRestantesTexto(a.diasParaVencer)}</span></>}</td>
              <td>{a.serviciosAutorizados.join(', ')}</td>
              <td><Badge tono={TONO_AUTORIZACION[a.estado]}>{ETIQUETA_AUTORIZACION[a.estado]}</Badge></td>
              {renovar && (
                <td>
                  {(a.estado === 'PorVencer' || a.estado === 'Vigente' || a.estado === 'Vencida') && (
                    <Link className={`btn btn-sm ${a.estado === 'PorVencer' ? 'btn-primario' : ''}`} to={`/solicitudes/nueva?renovar=${a.idAutorizacion}`}>Renovar</Link>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Autorizaciones del titular, con acceso a la renovación (CUS-17, RF-33) */
export function MisAutorizacionesPage() {
  const { data, loading, error } = useAsync(() => autorizacionesApi.mias(), []);
  return (
    <>
      <Encabezado titulo="Mis autorizaciones" cus="RF-32 · CUS-17" descripcion="Renueve antes de la fecha de vencimiento para mantener la autorización vigente." />
      <ErrorApi error={error} />
      <Card>{loading ? <Cargando /> : <Tabla items={data ?? []} renovar />}</Card>
    </>
  );
}

/** Seguimiento de autorizaciones otorgadas (M8: RF-32, RF-33) */
export function AutorizacionesPage() {
  const [estado, setEstado] = useState<EstadoAutorizacion | ''>('');
  const { data, loading, error } = useAsync(() => autorizacionesApi.listar(estado), [estado]);
  return (
    <>
      <Encabezado titulo="Autorizaciones otorgadas" cus="RF-32 · RF-33" />
      <Card>
        <div className="filtros">
          <Campo etiqueta="Estado" className="angosto">
            {(id) => (
              <select id={id} value={estado} onChange={(e) => setEstado(e.target.value as EstadoAutorizacion | '')}>
                <option value="">Todos</option>
                {(['Vigente', 'PorVencer', 'Vencida', 'SinEfecto'] as const).map((k) => <option key={k} value={k}>{ETIQUETA_AUTORIZACION[k]}</option>)}
              </select>
            )}
          </Campo>
        </div>
        <ErrorApi error={error} />
        {loading ? <Cargando /> : <Tabla items={data ?? []} />}
      </Card>
    </>
  );
}
