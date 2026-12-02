import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { catalogosApi, establecimientosApi } from '../../api/services';
import type { Establecimiento, EstadoEstablecimiento, FiltroEstablecimientos } from '../../api/types';
import { Badge, Campo, Card, Cargando, Encabezado, ErrorApi, Vacio } from '../../components/ui';
import { useAsync } from '../../hooks/useAsync';
import { DEPARTAMENTOS } from './EstablecimientoFormPage';

const TONO_EST: Record<EstadoEstablecimiento, 'ok' | 'neutral' | 'error' | 'warn'> = {
  Autorizado: 'ok',
  Registrado: 'neutral',
  NoAutorizado: 'error',
  Suspendido: 'warn',
};
const ETQ_EST: Record<EstadoEstablecimiento, string> = {
  Autorizado: 'Autorizado',
  Registrado: 'Registrado',
  NoAutorizado: 'No autorizado',
  Suspendido: 'Suspendido',
};

export function EstadoEstablecimientoBadge({ estado }: { estado: EstadoEstablecimiento }) {
  return <Badge tono={TONO_EST[estado]}>{ETQ_EST[estado]}</Badge>;
}

function TablaEstablecimientos({ items, mostrarTitular }: { items: Establecimiento[]; mostrarTitular?: boolean }) {
  if (!items.length) return <Vacio>No se encontraron establecimientos.</Vacio>;
  return (
    <div className="tabla-wrap">
      <table>
        <thead>
          <tr>
            <th>Establecimiento</th>
            {mostrarTitular && <th>Titular (RUC)</th>}
            <th>Tipo / categoría</th>
            <th>Sedes</th>
            <th>RENIPRESS</th>
            <th>Estado</th>
          </tr>
        </thead>
        <tbody>
          {items.map((e) => (
            <tr key={e.idEstablecimiento}>
              <td><Link to={`/establecimientos/${e.idEstablecimiento}`}>{e.nombreEstablecimiento}</Link></td>
              {mostrarTitular && <td>{e.razonSocialTitular}<br /><span className="muted">{e.rucTitular}</span></td>}
              <td>{e.nombreTipo}<br /><span className="muted">{e.nombreCategoria}</span></td>
              <td>{e.sedes.map((s) => `${s.distrito} (${s.departamento})`).join(', ')}</td>
              <td>{e.codigoIpress ?? '—'}</td>
              <td><EstadoEstablecimientoBadge estado={e.estado} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Establecimientos del titular en sesión */
export function MisEstablecimientosPage() {
  const { data, loading, error } = useAsync(() => establecimientosApi.mios(), []);
  return (
    <>
      <Encabezado titulo="Mis establecimientos" cus="CUS-04">
        <Link to="/establecimientos/nuevo" className="btn btn-primario">+ Registrar establecimiento</Link>
      </Encabezado>
      <ErrorApi error={error} />
      <Card>{loading ? <Cargando /> : <TablaEstablecimientos items={data ?? []} />}</Card>
    </>
  );
}

/** RF-06 Buscar establecimientos por nombre, RUC, tipo, categoría, jurisdicción o estado */
export function BuscarEstablecimientosPage() {
  const cat = useAsync(() => Promise.all([catalogosApi.tiposEstablecimiento(), catalogosApi.categorias()]), []);
  const [filtro, setFiltro] = useState<FiltroEstablecimientos>({});
  const [aplicado, setAplicado] = useState<FiltroEstablecimientos>({});
  const { data, loading, error } = useAsync(() => establecimientosApi.buscar(aplicado), [JSON.stringify(aplicado)]);
  const set = <K extends keyof FiltroEstablecimientos>(k: K, v: FiltroEstablecimientos[K]) => setFiltro((p) => ({ ...p, [k]: v }));

  const buscar = (e: FormEvent) => {
    e.preventDefault();
    setAplicado({ ...filtro });
  };

  return (
    <>
      <Encabezado titulo="Establecimientos" cus="RF-06" descripcion="Búsqueda de establecimientos registrados." />
      <Card>
        <form className="filtros" onSubmit={buscar}>
          <Campo etiqueta="Nombre">{(id) => <input id={id} value={filtro.nombre ?? ''} onChange={(e) => set('nombre', e.target.value)} />}</Campo>
          <Campo etiqueta="RUC del titular" className="angosto">{(id) => <input id={id} inputMode="numeric" maxLength={11} value={filtro.ruc ?? ''} onChange={(e) => set('ruc', e.target.value)} />}</Campo>
          <Campo etiqueta="Tipo" className="angosto">
            {(id) => (
              <select id={id} value={filtro.idTipoEst ?? ''} onChange={(e) => set('idTipoEst', e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">Todos</option>
                {cat.data?.[0].map((t) => <option key={t.idTipoEst} value={t.idTipoEst}>{t.nombreTipo}</option>)}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Categoría" className="angosto">
            {(id) => (
              <select id={id} value={filtro.idCategoriaEst ?? ''} onChange={(e) => set('idCategoriaEst', e.target.value ? Number(e.target.value) : undefined)}>
                <option value="">Todas</option>
                {cat.data?.[1].map((c) => <option key={c.idCategoriaEst} value={c.idCategoriaEst}>{c.nombreCategoria}</option>)}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Departamento" className="angosto">
            {(id) => (
              <select id={id} value={filtro.departamento ?? ''} onChange={(e) => set('departamento', e.target.value)}>
                <option value="">Todos</option>
                {DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
              </select>
            )}
          </Campo>
          <Campo etiqueta="Estado" className="angosto">
            {(id) => (
              <select id={id} value={filtro.estado ?? ''} onChange={(e) => set('estado', e.target.value as EstadoEstablecimiento | '')}>
                <option value="">Todos</option>
                {Object.entries(ETQ_EST).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            )}
          </Campo>
          <button type="submit" className="btn-primario">Buscar</button>
          <button type="button" onClick={() => { setFiltro({}); setAplicado({}); }}>Limpiar</button>
        </form>
        <ErrorApi error={error} />
        {loading ? <Cargando /> : <TablaEstablecimientos items={data ?? []} mostrarTitular />}
      </Card>
    </>
  );
}
