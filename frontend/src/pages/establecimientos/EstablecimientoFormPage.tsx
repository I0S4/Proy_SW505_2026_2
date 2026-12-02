import { useMemo, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { catalogosApi, establecimientosApi } from '../../api/services';
import type { EstablecimientoGuardar, SedeGuardar, ValidacionRenipress } from '../../api/types';
import { Alerta, Campo, Card, Cargando, Encabezado, ErrorApi } from '../../components/ui';
import { useAccion, useAsync } from '../../hooks/useAsync';
import { limpiarErrores, requerido, validarCodigoRenipress, validarEmail, validarUbigeo } from '../../domain/validacion';

export const DEPARTAMENTOS = [
  'Amazonas', 'Áncash', 'Apurímac', 'Arequipa', 'Ayacucho', 'Cajamarca', 'Callao', 'Cusco', 'Huancavelica', 'Huánuco',
  'Ica', 'Junín', 'La Libertad', 'Lambayeque', 'Lima', 'Loreto', 'Madre de Dios', 'Moquegua', 'Pasco', 'Piura', 'Puno',
  'San Martín', 'Tacna', 'Tumbes', 'Ucayali',
];

const SEDE_VACIA: SedeGuardar = { nombre: 'Sede principal', direccion: '', departamento: 'Lima', provincia: 'Lima', distrito: '', ubigeo: '' };

export function erroresSede(s: SedeGuardar) {
  return limpiarErrores({
    nombre: requerido(s.nombre, 'El nombre de la sede'),
    direccion: requerido(s.direccion, 'La dirección'),
    provincia: requerido(s.provincia, 'La provincia'),
    distrito: requerido(s.distrito, 'El distrito'),
    ubigeo: validarUbigeo(s.ubigeo),
  });
}

export function FormSede({ sede, onCambio, errores }: { sede: SedeGuardar; onCambio: (s: SedeGuardar) => void; errores: Record<string, string | undefined> }) {
  const set = (k: keyof SedeGuardar, v: string) => onCambio({ ...sede, [k]: v });
  return (
    <div className="grid grid-3">
      <Campo etiqueta="Nombre de la sede" requerido error={errores.nombre}>
        {(id, a) => <input id={id} {...a} value={sede.nombre} onChange={(e) => set('nombre', e.target.value)} />}
      </Campo>
      <Campo etiqueta="Dirección" requerido error={errores.direccion} className="span-2">
        {(id, a) => <input id={id} {...a} maxLength={250} value={sede.direccion} onChange={(e) => set('direccion', e.target.value)} />}
      </Campo>
      <Campo etiqueta="Departamento" requerido>
        {(id) => (
          <select id={id} value={sede.departamento} onChange={(e) => set('departamento', e.target.value)}>
            {DEPARTAMENTOS.map((d) => <option key={d}>{d}</option>)}
          </select>
        )}
      </Campo>
      <Campo etiqueta="Provincia" requerido error={errores.provincia}>
        {(id, a) => <input id={id} {...a} maxLength={50} value={sede.provincia} onChange={(e) => set('provincia', e.target.value)} />}
      </Campo>
      <Campo etiqueta="Distrito" requerido error={errores.distrito}>
        {(id, a) => <input id={id} {...a} maxLength={50} value={sede.distrito} onChange={(e) => set('distrito', e.target.value)} />}
      </Campo>
      <Campo etiqueta="Ubigeo (INEI)" requerido error={errores.ubigeo} ayuda="6 dígitos. La autoridad competente se asigna según la jurisdicción.">
        {(id, a) => <input id={id} {...a} inputMode="numeric" maxLength={6} value={sede.ubigeo} onChange={(e) => set('ubigeo', e.target.value.replace(/\D/g, ''))} />}
      </Campo>
    </div>
  );
}

/** CUS-04 Registrar establecimiento y sedes, incluye CUS-24 Validar RENIPRESS (RF-02 a RF-05) */
export function EstablecimientoFormPage() {
  const nav = useNavigate();
  const loc = useLocation();
  const recien = (loc.state as { recienRegistrado?: boolean } | null)?.recienRegistrado;
  const cat = useAsync(async () => {
    const [tipos, categorias, especialidades] = await Promise.all([
      catalogosApi.tiposEstablecimiento(),
      catalogosApi.categorias(),
      catalogosApi.especialidades(),
    ]);
    return { tipos, categorias, especialidades };
  }, []);

  const [f, setF] = useState<EstablecimientoGuardar>({
    idTipoEst: 0,
    codigoIpress: '',
    nombreEstablecimiento: '',
    directorMedico: { nombres: '', numeroColegiatura: '' },
    servicios: [],
    telefono: '',
    email: '',
    horarioAtencion: '',
    sedes: [{ ...SEDE_VACIA }],
  });
  const [renipress, setRenipress] = useState<ValidacionRenipress | null>(null);
  const [errores, setErrores] = useState<Record<string, string | undefined>>({});
  const [erroresSedes, setErroresSedes] = useState<Record<string, string | undefined>[]>([]);
  const validacion = useAccion();
  const { enviando, error, ejecutar } = useAccion();

  const tipo = cat.data?.tipos.find((t) => t.idTipoEst === f.idTipoEst);
  const categoria = cat.data?.categorias.find((c) => c.idCategoriaEst === tipo?.idCategoriaEst);
  const maxSedes = categoria?.maxDirecciones ?? 1;
  const renipressOk = renipress?.codigo === f.codigoIpress && (renipress.valido || renipress.servicioNoDisponible);

  const set = <K extends keyof EstablecimientoGuardar>(k: K, v: EstablecimientoGuardar[K]) => setF((p) => ({ ...p, [k]: v }));
  const toggleServicio = (s: string) =>
    set('servicios', f.servicios.includes(s) ? f.servicios.filter((x) => x !== s) : [...f.servicios, s]);

  const validarCodigo = async () => {
    const err = validarCodigoRenipress(f.codigoIpress);
    setErrores((e) => ({ ...e, codigoIpress: err ?? undefined }));
    if (err) return;
    const r = await validacion.ejecutar(() => establecimientosApi.validarRenipress(f.codigoIpress));
    if (r) setRenipress(r);
  };

  const sedesTexto = useMemo(() => `${f.sedes.length} de ${maxSedes} permitidas para la categoría ${categoria?.nombreCategoria ?? '—'}`, [f.sedes.length, maxSedes, categoria]);

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    const errs = limpiarErrores({
      idTipoEst: f.idTipoEst ? null : 'Seleccione el tipo de establecimiento.',
      nombreEstablecimiento: requerido(f.nombreEstablecimiento, 'El nombre comercial'),
      codigoIpress: validarCodigoRenipress(f.codigoIpress) ?? (renipressOk ? null : 'Valide el código en RENIPRESS antes de continuar.'),
      directorNombres: requerido(f.directorMedico.nombres, 'El nombre del director médico'),
      directorCmp: /^\d{4,6}$/.test(f.directorMedico.numeroColegiatura) ? null : 'El CMP debe tener entre 4 y 6 dígitos.',
      servicios: f.servicios.length ? null : 'Seleccione al menos un servicio.',
      email: f.email ? validarEmail(f.email) : null,
      sedes: f.sedes.length > maxSedes ? `La categoría ${categoria?.nombreCategoria} admite como máximo ${maxSedes} sede(s).` : null,
    });
    const errSedes = f.sedes.map(erroresSede);
    setErrores(errs);
    setErroresSedes(errSedes);
    if (Object.keys(errs).length || errSedes.some((s) => Object.keys(s).length)) return;
    const r = await ejecutar(() => establecimientosApi.registrar(f));
    if (r) nav(`/establecimientos/${r.idEstablecimiento}`, { state: { creado: true } });
  };

  if (cat.loading) return <Cargando />;
  if (cat.error || !cat.data) return <ErrorApi error={cat.error} />;

  return (
    <>
      <Encabezado titulo="Registrar establecimiento" cus="CUS-04" descripcion="Datos del establecimiento, su director médico, servicios y sedes." />
      {recien && <Alerta tipo="ok">Sus datos de titular se registraron. Ahora registre su establecimiento.</Alerta>}
      <ErrorApi error={error} />
      <form onSubmit={enviar} noValidate>
        <Card titulo="Datos del establecimiento">
          <div className="grid grid-2">
            <Campo etiqueta="Nombre comercial" requerido error={errores.nombreEstablecimiento} className="span-2">
              {(id, a) => <input id={id} {...a} maxLength={200} value={f.nombreEstablecimiento} onChange={(e) => set('nombreEstablecimiento', e.target.value)} />}
            </Campo>
            <Campo etiqueta="Tipo de establecimiento" requerido error={errores.idTipoEst}>
              {(id, a) => (
                <select id={id} {...a} value={f.idTipoEst} onChange={(e) => set('idTipoEst', Number(e.target.value))}>
                  <option value={0}>Seleccione…</option>
                  {cat.data!.tipos.map((t) => (
                    <option key={t.idTipoEst} value={t.idTipoEst}>{t.nombreTipo}</option>
                  ))}
                </select>
              )}
            </Campo>
            <Campo etiqueta="Categoría" ayuda="Se asigna según el tipo (catálogo vigente, RF-04).">
              {(id) => <input id={id} value={categoria ? `${categoria.nombreCategoria} · ${tipo?.alcanceAtencion}` : ''} disabled />}
            </Campo>
            <Campo
              etiqueta="Código RENIPRESS (IPRESS)"
              requerido
              error={errores.codigoIpress}
              ayuda="Código asignado por SUSALUD. El sistema solo lo valida; no lo genera."
            >
              {(id, a) => (
                <div className="acciones" style={{ flexWrap: 'nowrap' }}>
                  <input
                    id={id}
                    {...a}
                    inputMode="numeric"
                    maxLength={8}
                    value={f.codigoIpress}
                    onChange={(e) => {
                      set('codigoIpress', e.target.value.replace(/\D/g, ''));
                      setRenipress(null);
                    }}
                  />
                  <button type="button" onClick={validarCodigo} disabled={validacion.enviando || f.codigoIpress.length !== 8}>
                    {validacion.enviando ? 'Validando…' : 'Validar'}
                  </button>
                </div>
              )}
            </Campo>
            <div>
              <ErrorApi error={validacion.error} />
              {renipress && renipress.codigo === f.codigoIpress && (
                <Alerta tipo={renipress.valido ? 'ok' : renipress.servicioNoDisponible ? 'warn' : 'error'}>
                  {renipress.mensaje}
                  {renipress.nombreRegistrado && <> Registrado como: <strong>{renipress.nombreRegistrado}</strong></>}
                </Alerta>
              )}
            </div>
            <Campo etiqueta="Teléfono">
              {(id) => <input id={id} type="tel" maxLength={20} value={f.telefono} onChange={(e) => set('telefono', e.target.value)} />}
            </Campo>
            <Campo etiqueta="Correo del establecimiento" error={errores.email}>
              {(id, a) => <input id={id} {...a} type="email" maxLength={100} value={f.email} onChange={(e) => set('email', e.target.value)} />}
            </Campo>
            <Campo etiqueta="Horario de atención" className="span-2">
              {(id) => <input id={id} maxLength={100} placeholder="Lun-Vie 8:00-20:00" value={f.horarioAtencion} onChange={(e) => set('horarioAtencion', e.target.value)} />}
            </Campo>
          </div>
        </Card>

        <Card titulo="Director médico responsable">
          {tipo?.perfilDirector && <p className="muted">Perfil requerido: {tipo.perfilDirector}</p>}
          <div className="grid grid-2">
            <Campo etiqueta="Nombres y apellidos" requerido error={errores.directorNombres}>
              {(id, a) => (
                <input id={id} {...a} maxLength={100} value={f.directorMedico.nombres} onChange={(e) => set('directorMedico', { ...f.directorMedico, nombres: e.target.value })} />
              )}
            </Campo>
            <Campo etiqueta="N.° de colegiatura (CMP)" requerido error={errores.directorCmp}>
              {(id, a) => (
                <input id={id} {...a} inputMode="numeric" maxLength={6} value={f.directorMedico.numeroColegiatura} onChange={(e) => set('directorMedico', { ...f.directorMedico, numeroColegiatura: e.target.value.replace(/\D/g, '') })} />
              )}
            </Campo>
          </div>
        </Card>

        <Card titulo="Servicios que ofrece">
          {errores.servicios && <Alerta tipo="error">{errores.servicios}</Alerta>}
          <div className="check-lista">
            {cat.data.especialidades.map((s) => (
              <label key={s.idEspecialidad}>
                <input type="checkbox" checked={f.servicios.includes(s.nombreEspecialidad)} onChange={() => toggleServicio(s.nombreEspecialidad)} />
                {s.nombreEspecialidad}
              </label>
            ))}
          </div>
        </Card>

        <Card
          titulo="Sedes"
          acciones={
            <button type="button" className="btn-sm" disabled={f.sedes.length >= maxSedes} onClick={() => set('sedes', [...f.sedes, { ...SEDE_VACIA, nombre: `Sede ${f.sedes.length + 1}` }])}>
              + Agregar sede
            </button>
          }
        >
          <p className="muted">{sedesTexto}</p>
          {errores.sedes && <Alerta tipo="error">{errores.sedes}</Alerta>}
          {f.sedes.map((s, i) => (
            <fieldset key={i} style={{ border: '1px solid var(--c-borde)', borderRadius: 6, padding: 12, marginBottom: 12 }}>
              <legend className="muted">Sede {i + 1}</legend>
              <FormSede sede={s} errores={erroresSedes[i] ?? {}} onCambio={(ns) => set('sedes', f.sedes.map((x, j) => (j === i ? ns : x)))} />
              {f.sedes.length > 1 && (
                <button type="button" className="btn-link" style={{ marginTop: 8 }} onClick={() => set('sedes', f.sedes.filter((_, j) => j !== i))}>
                  Quitar sede
                </button>
              )}
            </fieldset>
          ))}
        </Card>

        <div className="acciones derecha">
          <Link to="/establecimientos/mios" className="btn">Cancelar</Link>
          <button type="submit" className="btn-primario" disabled={enviando}>
            {enviando ? 'Registrando…' : 'Registrar establecimiento'}
          </button>
        </div>
      </form>
    </>
  );
}
