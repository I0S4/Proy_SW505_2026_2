import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { expedientesApi } from '../../api/services';
import type { EstadoExpediente, FiltroBandeja } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Badge, Campo, Card, Cargando, Encabezado, ErrorApi, EstadoBadge, Vacio } from '../../components/ui';
import { ETIQUETA_ESTADO, ORDEN_ESTADOS } from '../../domain/estados';
import { diasRestantesTexto, fecha } from '../../domain/formato';
import { useAsync } from '../../hooks/useAsync';

/** CUS-20 Gestionar bandeja de expedientes (RF-36): filtros y alertas de plazos */
export function BandejaPage() {
  const { tieneRol } = useAuth();
  const [params, setParams] = useSearchParams();
  const aplicado: FiltroBandeja = {
    estado: (params.get('estado') ?? '') as EstadoExpediente | '',
    q: params.get('q') ?? '',
    soloVencidos: params.get('soloVencidos') === 'true',
  };
  const [filtro, setFiltro] = useState(aplicado);
  const { data, loading, error } = useAsync(() => expedientesApi.bandeja(aplicado), [params.toString()]);

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    const p = new URLSearchParams();
    if (filtro.estado) p.set('estado', filtro.estado);
    if (filtro.q) p.set('q', filtro.q);
    if (filtro.soloVencidos) p.set('soloVencidos', 'true');
    setParams(p);
  };

  const descripcion = tieneRol('MesaPartes')
    ? 'Expedientes por recibir, verificar admisibilidad y asignar.'
    : tieneRol('Evaluador')
      ? 'Expedientes asignados a usted.'
      : 'Expedientes en decisión y resueltos.';

  return (
    <>
      <Encabezado titulo="Bandeja de expedientes" cus="CUS-20" descripcion={descripcion} />
      <Card>
        <form className="filtros" onSubmit={buscar}>
          <Campo etiqueta="Buscar">{(id) => <input id={id} placeholder="N.° de expediente o establecimiento" value={filtro.q} onChange={(e) => setFiltro({ ...filtro, q: e.target.value })} />}</Campo>
          <Campo etiqueta="Estado" className="angosto">
            {(id) => (
              <select id={id} value={filtro.estado} onChange={(e) => setFiltro({ ...filtro, estado: e.target.value as EstadoExpediente | '' })}>
                <option value="">Todos</option>
                {ORDEN_ESTADOS.map((s) => <option key={s} value={s}>{ETIQUETA_ESTADO[s]}</option>)}
              </select>
            )}
          </Campo>
          <label style={{ display: 'flex', gap: 6, alignItems: 'center', paddingBottom: 8 }}>
            <input type="checkbox" checked={!!filtro.soloVencidos} onChange={(e) => setFiltro({ ...filtro, soloVencidos: e.target.checked })} />
            Plazo vencido o ≤ 5 días
          </label>
          <button type="submit" className="btn-primario">Filtrar</button>
        </form>
        <ErrorApi error={error} />
        {loading ? <Cargando /> : !data?.length ? <Vacio>No hay expedientes en su bandeja con esos filtros.</Vacio> : (
          <div className="tabla-wrap">
            <table>
              <thead>
                <tr><th>Expediente</th><th>Procedimiento</th><th>Establecimiento</th><th>Presentado</th><th>Estado</th><th>Evaluador</th><th>Plazo</th></tr>
              </thead>
              <tbody>
                {data.map((x) => (
                  <tr key={x.idSolicitud}>
                    <td><Link to={`/expedientes/${x.idSolicitud}`}>{x.numeroExpediente}</Link></td>
                    <td>{x.tipoSolicitud}</td>
                    <td>{x.establecimiento}<br /><span className="muted">{x.sede}</span></td>
                    <td>{fecha(x.fechaPresentacion)}</td>
                    <td><EstadoBadge estado={x.estado} /></td>
                    <td>{x.evaluador ?? '—'}</td>
                    <td>
                      {x.diasRestantes == null ? '—' : (
                        <Badge tono={x.diasRestantes < 0 ? 'error' : x.diasRestantes <= 5 ? 'warn' : 'neutral'}>{diasRestantesTexto(x.diasRestantes)}</Badge>
                      )}
                    </td>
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
