import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ApiError } from '../../api/client';
import { titularesApi } from '../../api/services';
import type { TipoDocumento, TitularGuardar } from '../../api/types';
import { Alerta, Campo, Card, Cargando, Encabezado, ErrorApi } from '../../components/ui';
import { useAccion, useAsync } from '../../hooks/useAsync';
import { limpiarErrores, requerido, validarDocumento, validarEmail, validarRuc, type Errores } from '../../domain/validacion';

const VACIO: TitularGuardar = {
  tipoPersona: 'JURIDICA',
  tipoDoc: 'RUC',
  numeroDoc: '',
  ruc: '',
  razonSocial: '',
  domicilioFiscal: '',
  telefono: '',
  correo: '',
  representanteLegal: { tipoDoc: 'DNI', numeroDoc: '', nombres: '', apellidos: '' },
};

type CampoT = 'ruc' | 'razonSocial' | 'domicilioFiscal' | 'correo' | 'numeroDoc' | 'repDoc' | 'repNombres' | 'repApellidos';

export function validarTitular(t: TitularGuardar): Errores<CampoT> {
  const rep = t.representanteLegal;
  const juridica = t.tipoPersona === 'JURIDICA';
  return limpiarErrores<CampoT>({
    ruc: validarRuc(t.ruc),
    razonSocial: requerido(t.razonSocial, juridica ? 'La razón social' : 'El nombre completo'),
    domicilioFiscal: requerido(t.domicilioFiscal, 'El domicilio fiscal'),
    correo: validarEmail(t.correo),
    numeroDoc: !juridica ? validarDocumento(t.tipoDoc, t.numeroDoc) : null,
    repDoc: juridica ? (rep?.numeroDoc ? validarDocumento(rep.tipoDoc, rep.numeroDoc) : 'El documento del representante es obligatorio.') : null,
    repNombres: juridica ? requerido(rep?.nombres, 'Los nombres') : null,
    repApellidos: juridica ? requerido(rep?.apellidos, 'Los apellidos') : null,
  });
}

/** CUS-03 Registrar titular (RF-01) */
export function TitularPage() {
  const nav = useNavigate();
  const cuentaNueva = (useLocation().state as { cuentaNueva?: boolean } | null)?.cuentaNueva;
  const { data, loading, error: errCarga } = useAsync(
    () => titularesApi.miTitular().catch((e) => (e instanceof ApiError && e.status === 404 ? null : Promise.reject(e))),
    [],
  );
  const [t, setT] = useState<TitularGuardar>(VACIO);
  const [errores, setErrores] = useState<Errores<CampoT>>({});
  const [guardado, setGuardado] = useState(false);
  const { enviando, error, ejecutar } = useAccion();
  const existe = !!data;

  useEffect(() => {
    if (data) {
      const { idTitular: _id, ...resto } = data;
      setT({ ...VACIO, ...resto, representanteLegal: resto.representanteLegal ?? VACIO.representanteLegal });
    }
  }, [data]);

  if (loading) return <Cargando />;

  const set = <K extends keyof TitularGuardar>(k: K, v: TitularGuardar[K]) => setT((p) => ({ ...p, [k]: v }));
  const setRep = (k: keyof NonNullable<TitularGuardar['representanteLegal']>, v: string) =>
    setT((p) => ({ ...p, representanteLegal: { ...(p.representanteLegal ?? VACIO.representanteLegal!), [k]: v } }));

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    setGuardado(false);
    const errs = validarTitular(t);
    setErrores(errs);
    if (Object.keys(errs).length) return;
    const payload: TitularGuardar = {
      ...t,
      // Persona jurídica: el RUC es su documento. Natural: DNI/CE + RUC 10.
      tipoDoc: t.tipoPersona === 'JURIDICA' ? 'RUC' : t.tipoDoc,
      numeroDoc: t.tipoPersona === 'JURIDICA' ? t.ruc : t.numeroDoc,
      representanteLegal: t.tipoPersona === 'JURIDICA' ? t.representanteLegal : null,
    };
    const r = await ejecutar(() => (existe ? titularesApi.actualizar(payload) : titularesApi.registrar(payload)));
    if (r) {
      setGuardado(true);
      if (!existe) nav('/establecimientos/nuevo', { state: { recienRegistrado: true } });
    }
  };

  const juridica = t.tipoPersona === 'JURIDICA';

  return (
    <>
      <Encabezado titulo={existe ? 'Mis datos de titular' : 'Registrar titular'} cus="CUS-03" descripcion="Persona natural o jurídica responsable del establecimiento de salud." />
      <ErrorApi error={errCarga || error} />
      {cuentaNueva && !existe && <Alerta tipo="ok">Su cuenta fue creada. Para iniciar trámites, registre ahora sus datos de titular.</Alerta>}
      {guardado && <Alerta tipo="ok">Datos guardados correctamente.</Alerta>}
      <form onSubmit={enviar} noValidate>
        <Card titulo="Datos del titular">
          <div className="grid grid-2">
            <Campo etiqueta="Tipo de persona" requerido>
              {(id) => (
                <select id={id} value={t.tipoPersona} onChange={(e) => set('tipoPersona', e.target.value as TitularGuardar['tipoPersona'])} disabled={existe}>
                  <option value="JURIDICA">Persona jurídica</option>
                  <option value="NATURAL">Persona natural con negocio</option>
                </select>
              )}
            </Campo>
            <Campo etiqueta="RUC" requerido error={errores.ruc} ayuda="11 dígitos">
              {(id, a) => <input id={id} {...a} inputMode="numeric" maxLength={11} value={t.ruc} onChange={(e) => set('ruc', e.target.value.replace(/\D/g, ''))} disabled={existe} />}
            </Campo>
            {!juridica && (
              <>
                <Campo etiqueta="Tipo de documento" requerido>
                  {(id) => (
                    <select id={id} value={t.tipoDoc} onChange={(e) => set('tipoDoc', e.target.value as TipoDocumento)}>
                      <option value="DNI">DNI</option>
                      <option value="CE">Carné de extranjería</option>
                    </select>
                  )}
                </Campo>
                <Campo etiqueta="Número de documento" requerido error={errores.numeroDoc}>
                  {(id, a) => <input id={id} {...a} value={t.numeroDoc} onChange={(e) => set('numeroDoc', e.target.value.trim())} />}
                </Campo>
              </>
            )}
            <Campo etiqueta={juridica ? 'Razón social' : 'Nombre completo'} requerido error={errores.razonSocial} className="span-2">
              {(id, a) => <input id={id} {...a} maxLength={200} value={t.razonSocial} onChange={(e) => set('razonSocial', e.target.value)} />}
            </Campo>
            <Campo etiqueta="Domicilio fiscal" requerido error={errores.domicilioFiscal} className="span-2">
              {(id, a) => <input id={id} {...a} maxLength={250} value={t.domicilioFiscal} onChange={(e) => set('domicilioFiscal', e.target.value)} />}
            </Campo>
            <Campo etiqueta="Correo de contacto" requerido error={errores.correo} ayuda="Aquí llegarán las notificaciones del trámite.">
              {(id, a) => <input id={id} {...a} type="email" maxLength={100} value={t.correo} onChange={(e) => set('correo', e.target.value)} />}
            </Campo>
            <Campo etiqueta="Teléfono">
              {(id) => <input id={id} type="tel" maxLength={20} value={t.telefono ?? ''} onChange={(e) => set('telefono', e.target.value)} />}
            </Campo>
          </div>
        </Card>

        {juridica && (
          <Card titulo="Representante legal">
            <div className="grid grid-2">
              <Campo etiqueta="Tipo de documento" requerido>
                {(id) => (
                  <select id={id} value={t.representanteLegal?.tipoDoc ?? 'DNI'} onChange={(e) => setRep('tipoDoc', e.target.value)}>
                    <option value="DNI">DNI</option>
                    <option value="CE">Carné de extranjería</option>
                  </select>
                )}
              </Campo>
              <Campo etiqueta="Número de documento" requerido error={errores.repDoc}>
                {(id, a) => <input id={id} {...a} value={t.representanteLegal?.numeroDoc ?? ''} onChange={(e) => setRep('numeroDoc', e.target.value.trim())} />}
              </Campo>
              <Campo etiqueta="Nombres" requerido error={errores.repNombres}>
                {(id, a) => <input id={id} {...a} value={t.representanteLegal?.nombres ?? ''} onChange={(e) => setRep('nombres', e.target.value)} />}
              </Campo>
              <Campo etiqueta="Apellidos" requerido error={errores.repApellidos}>
                {(id, a) => <input id={id} {...a} value={t.representanteLegal?.apellidos ?? ''} onChange={(e) => setRep('apellidos', e.target.value)} />}
              </Campo>
            </div>
            <p className="muted" style={{ marginTop: 12 }}>
              Los datos personales se usan solo para este trámite y no se publican (Ley N.° 29733).
            </p>
          </Card>
        )}
        <div className="acciones derecha">
          <button type="submit" className="btn-primario" disabled={enviando}>
            {enviando ? 'Guardando…' : existe ? 'Guardar cambios' : 'Registrar y continuar'}
          </button>
        </div>
      </form>
    </>
  );
}
