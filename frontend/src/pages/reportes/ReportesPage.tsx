import { useState } from 'react';
import { reportesApi } from '../../api/services';
import type { ConteoReporte, EstadoExpediente } from '../../api/types';
import { Campo, Card, Cargando, Encabezado, ErrorApi, Vacio } from '../../components/ui';
import { ETIQUETA_ESTADO, ORDEN_ESTADOS } from '../../domain/estados';
import { useAsync } from '../../hooks/useAsync';

function Barras({ datos, etiqueta }: { datos: ConteoReporte[]; etiqueta: (k: string) => string }) {
  if (!datos.length) return <Vacio>Sin datos en el periodo.</Vacio>;
  const max = Math.max(...datos.map((d) => d.cantidad), 1);
  const total = datos.reduce((a, d) => a + d.cantidad, 0);
  return (
    <div role="table" aria-label="Gráfico de barras">
      {datos.map((d) => (
        <div className="barra" role="row" key={d.clave}>
          <span role="cell">{etiqueta(d.clave)}</span>
          <div className="fondo" aria-hidden><div className="relleno" style={{ width: `${(d.cantidad / max) * 100}%` }} /></div>
          <span role="cell" className="num" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{d.cantidad}</span>
        </div>
      ))}
      <p className="muted" style={{ marginTop: 8 }}>Total: {total}</p>
    </div>
  );
}

function descargarCsv(nombre: string, filas: (string | number)[][]) {
  const csv = filas.map((f) => f.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}

const etqEstado = (k: string) => ETIQUETA_ESTADO[k as EstadoExpediente] ?? k;

/** CUS-23 Generar reportes (RF-42): por estado, por jurisdicción y tiempos de atención */
export function ReportesPage() {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const { data, loading, error } = useAsync(async () => {
    const [estado, jur, tiempos] = await Promise.all([
      reportesApi.porEstado(desde || undefined, hasta || undefined),
      reportesApi.porJurisdiccion(desde || undefined, hasta || undefined),
      reportesApi.tiemposAtencion(desde || undefined, hasta || undefined),
    ]);
    estado.sort((a, b) => ORDEN_ESTADOS.indexOf(a.clave as EstadoExpediente) - ORDEN_ESTADOS.indexOf(b.clave as EstadoExpediente));
    return { estado, jur, tiempos };
  }, [desde, hasta]);

  return (
    <>
      <Encabezado titulo="Reportes" cus="CUS-23" descripcion="Expedientes por estado, por jurisdicción y tiempos de atención.">
        {data && (
          <button
            type="button"
            onClick={() =>
              descargarCsv(`reporte-expedientes-${new Date().toISOString().slice(0, 10)}.csv`, [
                ['Reporte', 'Clave', 'Cantidad'],
                ...data.estado.map((d) => ['Por estado', etqEstado(d.clave), d.cantidad]),
                ...data.jur.map((d) => ['Por jurisdicción', d.clave, d.cantidad]),
                [],
                ['Procedimiento', 'Resueltos', 'Promedio (días)', 'Máximo (días)', 'Dentro del plazo'],
                ...data.tiempos.map((t) => [t.tipoSolicitud, t.expedientesResueltos, t.promedioDias, t.maximoDias, t.dentroDelPlazo]),
              ])
            }
          >
            Exportar CSV
          </button>
        )}
      </Encabezado>
      <Card>
        <div className="filtros" style={{ marginBottom: 0 }}>
          <Campo etiqueta="Presentados desde" className="angosto">{(id) => <input id={id} type="date" value={desde} onChange={(e) => setDesde(e.target.value)} />}</Campo>
          <Campo etiqueta="Hasta" className="angosto">{(id) => <input id={id} type="date" value={hasta} min={desde} onChange={(e) => setHasta(e.target.value)} />}</Campo>
        </div>
      </Card>
      <ErrorApi error={error} />
      {loading || !data ? <Cargando /> : (
        <>
          <div className="grid grid-2">
            <Card titulo="Expedientes por estado"><Barras datos={data.estado} etiqueta={etqEstado} /></Card>
            <Card titulo="Expedientes por jurisdicción"><Barras datos={data.jur} etiqueta={(k) => k} /></Card>
          </div>
          <Card titulo="Tiempos de atención (expedientes resueltos)">
            <div className="tabla-wrap">
              <table>
                <thead><tr><th>Procedimiento</th><th className="num">Resueltos</th><th className="num">Promedio (días)</th><th className="num">Máximo (días)</th><th className="num">Dentro del plazo legal</th></tr></thead>
                <tbody>
                  {data.tiempos.map((t) => (
                    <tr key={t.tipoSolicitud}>
                      <td>{t.tipoSolicitud}</td>
                      <td className="num">{t.expedientesResueltos}</td>
                      <td className="num">{t.promedioDias}</td>
                      <td className="num">{t.maximoDias}</td>
                      <td className="num">{t.expedientesResueltos ? `${t.dentroDelPlazo} (${Math.round((t.dentroDelPlazo / t.expedientesResueltos) * 100)} %)` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </>
  );
}
