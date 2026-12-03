// Patrón Facade (Fachada): un objeto por módulo oculta a las pantallas los detalles HTTP
// (rutas, verbos, multipart, token). Cada función es un endpoint de docs/contrato-api.md.
// Las pantallas solo llaman, p. ej., expedientesApi.recibir(id).
import { ConstructorMultipart } from '../patrones/constructorMultipart';
import { http } from './client';
import type * as T from './types';

/** Convención multipart del contrato, armada con el patrón Builder. */
const multipart = (datos: unknown, archivos: readonly File[] = []) => new ConstructorMultipart().datos(datos).archivos(archivos).construir();

// ---------- Seguridad (CUS-01, CUS-02) ----------
export const authApi = {
  login: (req: T.LoginRequest) =>
    http.post<T.LoginResponse>('/auth/login', req, { skipAuthRedirect: true }),
  /** Registro público: la cuenta siempre se crea con el rol Titular y queda con sesión iniciada. */
  registrar: (req: T.RegistroCuenta) =>
    http.post<T.LoginResponse>('/auth/registro', req, { skipAuthRedirect: true }),
  logout: () => http.post<void>('/auth/logout'),
  me: () => http.get<T.Usuario>('/auth/me'),
};

export const usuariosApi = {
  listar: (rol?: T.Rol) => http.get<T.Usuario[]>('/usuarios', { rol }),
  crear: (u: T.UsuarioCrear) => http.post<T.Usuario>('/usuarios', u),
  actualizar: (id: number, u: T.UsuarioActualizar) => http.put<T.Usuario>(`/usuarios/${id}`, u),
  desbloquear: (id: number) => http.post<void>(`/usuarios/${id}/desbloquear`),
};

// ---------- M3 Catálogos (CUS-05) ----------
export const catalogosApi = {
  categorias: () => http.get<T.CategoriaEstablecimiento[]>('/catalogos/categorias'),
  tiposEstablecimiento: () => http.get<T.TipoEstablecimiento[]>('/catalogos/tipos-establecimiento'),
  actualizarTipo: (id: number, t: Pick<T.TipoEstablecimiento, 'plazoVigenciaAnios'>) =>
    http.put<T.TipoEstablecimiento>(`/catalogos/tipos-establecimiento/${id}`, t),
  tiposSolicitud: () => http.get<T.TipoSolicitud[]>('/catalogos/tipos-solicitud'),
  especialidades: () => http.get<T.Especialidad[]>('/catalogos/especialidades'),
  /** Requisitos vigentes para un tipo de establecimiento y procedimiento (RF-08) */
  requisitos: (idTipoEst?: number, idTipoSolicitud?: number) =>
    http.get<T.Requisito[]>('/catalogos/requisitos', { idTipoEst, idTipoSolicitud }),
  crearRequisito: (r: T.RequisitoGuardar) => http.post<T.Requisito>('/catalogos/requisitos', r),
  actualizarRequisito: (id: number, r: T.RequisitoGuardar) =>
    http.put<T.Requisito>(`/catalogos/requisitos/${id}`, r),
  eliminarRequisito: (id: number) => http.del<void>(`/catalogos/requisitos/${id}`),
};

// ---------- M1 Titular y establecimientos (CUS-03, CUS-04, CUS-18, CUS-24) ----------
export const titularesApi = {
  /** Titular asociado al usuario en sesión; 404 si aún no se registró */
  miTitular: () => http.get<T.Titular>('/titulares/me'),
  registrar: (t: T.TitularGuardar) => http.post<T.Titular>('/titulares', t),
  actualizar: (t: T.TitularGuardar) => http.put<T.Titular>('/titulares/me', t),
};

export const establecimientosApi = {
  buscar: (f: T.FiltroEstablecimientos = {}) =>
    http.get<T.Establecimiento[]>('/establecimientos', { ...f }),
  mios: () => http.get<T.Establecimiento[]>('/establecimientos/mios'),
  obtener: (id: number) => http.get<T.Establecimiento>(`/establecimientos/${id}`),
  registrar: (e: T.EstablecimientoGuardar) => http.post<T.Establecimiento>('/establecimientos', e),
  agregarSede: (id: number, s: T.SedeGuardar) => http.post<T.Sede>(`/establecimientos/${id}/sedes`, s),
  validarRenipress: (codigo: string) =>
    http.post<T.ValidacionRenipress>('/renipress/validar', { codigo }),
  historial: (id: number) => http.get<T.CambioDatos[]>(`/establecimientos/${id}/cambios`),
  registrarCambio: (id: number, c: T.CambioDatosCrear) =>
    http.post<T.CambioDatos>(`/establecimientos/${id}/cambios`, c),
  lineaTiempo: (id: number) => http.get<T.EventoLineaTiempo[]>(`/establecimientos/${id}/linea-tiempo`),
};

// ---------- M2 Solicitudes y expedientes (CUS-06 a CUS-08, CUS-17, CUS-19, CUS-20) ----------
export const expedientesApi = {
  /** CUS-06 / CUS-17. archivos[i] corresponde a datos.documentos[i] */
  registrar: (datos: T.SolicitudCrear, archivos: File[]) =>
    http.postForm<T.SolicitudCreada>('/solicitudes', multipart(datos, archivos)),
  mias: () => http.get<T.ExpedienteResumen[]>('/solicitudes/mias'),
  /** Bandeja del rol en sesión (RF-36); el servidor filtra según el rol */
  bandeja: (f: T.FiltroBandeja = {}) => http.get<T.ExpedienteResumen[]>('/expedientes/bandeja', { ...f }),
  obtener: (id: number) => http.get<T.ExpedienteDetalle>(`/expedientes/${id}`),
  lineaTiempo: (id: number) => http.get<T.EventoLineaTiempo[]>(`/expedientes/${id}/linea-tiempo`),
  recibir: (id: number) => http.post<T.ExpedienteDetalle>(`/expedientes/${id}/recibir`),
  admisibilidad: (id: number, r: T.AdmisibilidadRequest) =>
    http.post<T.ExpedienteDetalle>(`/expedientes/${id}/admisibilidad`, r),
  asignar: (id: number, idEvaluador: number) =>
    http.post<T.ExpedienteDetalle>(`/expedientes/${id}/asignar`, { idEvaluador }),
  // M6/M7 desde el expediente
  evaluarDocumentos: (id: number, r: T.EvaluacionDocumentalRequest) =>
    http.post<T.ExpedienteDetalle>(`/expedientes/${id}/evaluacion-documental`, r),
  programarInspeccion: (id: number, r: T.ProgramarInspeccionRequest) =>
    http.post<T.Inspeccion>(`/expedientes/${id}/inspecciones`, r),
  informeTecnico: (id: number, r: T.InformeTecnicoRequest) =>
    http.post<T.ExpedienteDetalle>(`/expedientes/${id}/informe-tecnico`, r),
  /** CUS-16. 409 si hay observaciones pendientes (RF-30) */
  decidir: (id: number, r: T.DecisionRequest, resolucion: File | null) =>
    http.postForm<T.ExpedienteDetalle>(
      `/expedientes/${id}/decision`,
      multipart(r, resolucion ? [resolucion] : []),
    ),
};

// ---------- M4 Documentos (RF-16 a RF-19) ----------
export const documentosApi = {
  /** Devuelve un enlace firmado de MinIO con vigencia corta */
  enlaceDescarga: (idDocumento: number) =>
    http.get<{ url: string; expiraEn: string }>(`/documentos/${idDocumento}/descarga`),
  versiones: (idDocumento: number) => http.get<T.Documento[]>(`/documentos/${idDocumento}/versiones`),
  alertas: (dias = 30) => http.get<T.AlertaDocumento[]>('/documentos/alertas', { dias }),
};

// ---------- M5 Inspecciones (CUS-10, CUS-11) ----------
export const inspeccionesApi = {
  mias: () => http.get<T.Inspeccion[]>('/inspecciones/mias'),
  obtener: (id: number) => http.get<T.Inspeccion>(`/inspecciones/${id}`),
  reprogramar: (id: number, r: T.ReprogramarRequest) =>
    http.post<T.Inspeccion>(`/inspecciones/${id}/reprogramar`, r),
  cancelar: (id: number, motivo: string) => http.post<T.Inspeccion>(`/inspecciones/${id}/cancelar`, { motivo }),
  /** CUS-11: archivos = fotografías y acta */
  registrarResultado: (id: number, r: T.ResultadoInspeccionRequest, archivos: File[]) =>
    http.postForm<T.Inspeccion>(`/inspecciones/${id}/resultado`, multipart(r, archivos)),
  /** CUS-11 flujo 3a */
  noRealizada: (id: number, motivo: string) =>
    http.post<T.Inspeccion>(`/inspecciones/${id}/no-realizada`, { motivo }),
};

// ---------- M6 Observaciones (CUS-12 a CUS-14) ----------
export const observacionesApi = {
  /**
   * CUS-13: el titular subsana adjuntando evidencias.
   * Si reemplazaIdRequisito viene, el primer archivo es una nueva versión del documento
   * de ese requisito y la versión anterior se conserva (RF-17, RNF-15).
   */
  subsanar: (idObservacion: string, comentario: string, evidencias: File[], reemplazaIdRequisito?: number | null) =>
    http.postForm<T.Observacion>(
      `/observaciones/${idObservacion}/subsanacion`,
      multipart({ comentario, reemplazaIdRequisito: reemplazaIdRequisito ?? null }, evidencias),
    ),
  /** CUS-14 */
  verificar: (idObservacion: string, r: T.VerificacionRequest) =>
    http.post<T.Observacion>(`/observaciones/${idObservacion}/verificacion`, r),
};

// ---------- M8 Autorizaciones (RF-32, RF-33) ----------
export const autorizacionesApi = {
  mias: () => http.get<T.Autorizacion[]>('/autorizaciones/mias'),
  listar: (estado?: T.EstadoAutorizacion | '') => http.get<T.Autorizacion[]>('/autorizaciones', { estado }),
  alertas: (dias = 90) => http.get<T.Autorizacion[]>('/autorizaciones/alertas', { dias }),
};

// ---------- M9 Consulta pública (CUS-21), sin token ----------
export const publicoApi = {
  buscar: (f: T.FiltroPublico) => http.get<T.EstablecimientoPublico[]>('/publico/establecimientos', { ...f }),
};

// ---------- Transversales (CUS-22, CUS-23) ----------
export const bitacoraApi = {
  buscar: (f: T.FiltroBitacora) => http.get<T.Pagina<T.RegistroBitacora>>('/bitacora', { ...f }),
};

export const reportesApi = {
  porEstado: (desde?: string, hasta?: string) =>
    http.get<T.ConteoReporte[]>('/reportes/expedientes-por-estado', { desde, hasta }),
  porJurisdiccion: (desde?: string, hasta?: string) =>
    http.get<T.ConteoReporte[]>('/reportes/expedientes-por-jurisdiccion', { desde, hasta }),
  tiemposAtencion: (desde?: string, hasta?: string) =>
    http.get<T.TiempoAtencion[]>('/reportes/tiempos-atencion', { desde, hasta }),
};
