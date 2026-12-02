import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { publicoApi } from '../../api/services';
import type { EstablecimientoPublico, FiltroPublico } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Logo } from '../../components/Layout';
import { Alerta, Badge, Campo, Card, Cargando, ErrorApi, Vacio } from '../../components/ui';
import { ETIQUETA_AUTORIZACION, TONO_AUTORIZACION } from '../../domain/estados';
import { fecha } from '../../domain/formato';
import { useAccion } from '../../hooks/useAsync';

/**
 * CUS-21 Consulta pública, sin iniciar sesión (RF-37, RF-38).
 * Solo muestra campos públicos: nunca datos personales, documentos internos ni hallazgos (RNF-10).
 */
export function ConsultaPublicaPage() {
  const { usuario } = useAuth();
  const [f, setF] = useState<FiltroPublico>({ nombre: '', ruc: '', distrito: '', numeroAutorizacion: '' });
  const [resultados, setResultados] = useState<EstablecimientoPublico[] | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { enviando, error, ejecutar } = useAccion();

  const buscar = async (e: FormEvent) => {
    e.preventDefault();
    const filtro = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, (v ?? '').trim()])) as FiltroPublico;
    if (!Object.values(filtro).some(Boolean)) {
      setAviso('Ingrese al menos un criterio: nombre, RUC, distrito o número de autorización.');
      return;
    }
    if (filtro.ruc && !/^\d{11}$/.test(filtro.ruc)) {
      setAviso('El RUC debe tener 11 dígitos.');
      return;
    }
    setAviso(null);
    const r = await ejecutar(() => publicoApi.buscar(filtro));
    if (r) setResultados(r);
  };

  const set = (k: keyof FiltroPublico, v: string) => setF((p) => ({ ...p, [k]: v }));

  return (
    <div className="publico">
      <header>
        <Logo />
        <strong style={{ flex: 1 }}>Consulta de establecimientos de salud autorizados</strong>
        <Link to={usuario ? '/inicio' : '/login'}>{usuario ? 'Volver al sistema' : 'Iniciar sesión'}</Link>
      </header>
      <main>
        <p className="muted">
          Verifique si un establecimiento privado de salud cuenta con autorización sanitaria vigente y qué servicios tiene autorizados.
          <span className="cus">CUS-21</span>
        </p>
        <Card>
          <form className="filtros" onSubmit={buscar}>
            <Campo etiqueta="Nombre del establecimiento">{(id) => <input id={id} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} />}</Campo>
            <Campo etiqueta="RUC" className="angosto">{(id) => <input id={id} inputMode="numeric" maxLength={11} value={f.ruc} onChange={(e) => set('ruc', e.target.value.replace(/\D/g, ''))} />}</Campo>
            <Campo etiqueta="Distrito" className="angosto">{(id) => <input id={id} value={f.distrito} onChange={(e) => set('distrito', e.target.value)} />}</Campo>
            <Campo etiqueta="N.° de autorización" className="angosto">{(id) => <input id={id} placeholder="AS-2024-000311" value={f.numeroAutorizacion} onChange={(e) => set('numeroAutorizacion', e.target.value)} />}</Campo>
            <button type="submit" className="btn-primario" disabled={enviando}>Buscar</button>
          </form>
          {aviso && <Alerta tipo="warn">{aviso}</Alerta>}
          <ErrorApi error={error} />
        </Card>

        {enviando && <Cargando texto="Buscando…" />}
        {resultados && !enviando && (
          resultados.length === 0 ? (
            <Card><Vacio>No se encontraron establecimientos con esos criterios.</Vacio></Card>
          ) : (
            <>
              <p className="muted">{resultados.length} resultado(s)</p>
              {resultados.map((r, i) => (
                <Card key={i} titulo={r.nombreEstablecimiento} acciones={<Badge tono={TONO_AUTORIZACION[r.estadoAutorizacion]}>{ETIQUETA_AUTORIZACION[r.estadoAutorizacion]}</Badge>}>
                  <dl className="dl">
                    <dt>Dirección</dt><dd>{r.direccion}, {r.distrito}, {r.provincia}, {r.departamento}</dd>
                    <dt>Tipo y categoría</dt><dd>{r.tipo} · {r.categoria}</dd>
                    <dt>N.° de autorización</dt><dd>{r.numeroAutorizacion ?? '—'}</dd>
                    <dt>Vigente hasta</dt><dd>{fecha(r.fechaVencimiento)}</dd>
                    <dt>Servicios autorizados</dt>
                    <dd>{r.serviciosAutorizados.length ? <div className="chips">{r.serviciosAutorizados.map((s) => <span key={s} className="chip">{s}</span>)}</div> : '—'}</dd>
                  </dl>
                </Card>
              ))}
            </>
          )
        )}
        <p className="muted" style={{ fontSize: '0.8rem' }}>
          Información pública conforme a la Ley N.° 29733. No se muestran datos personales, documentos internos ni hallazgos de inspección.
        </p>
      </main>
    </div>
  );
}
