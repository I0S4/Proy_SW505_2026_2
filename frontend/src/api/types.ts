// Contrato de datos entre el frontend y la API ASP.NET Core.
// Los nombres siguen el modelo físico (Documentación/Modelado) en camelCase,
// que es como System.Text.Json serializa por defecto. Ver docs/contrato-api.md.

// ---------- Seguridad (CUS-01, CUS-02, RNF-04) ----------
export type Rol =
  | 'Titular'
  | 'MesaPartes'
  | 'Evaluador'
  | 'Inspector'
  | 'Autoridad'
  | 'Administrador';

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  roles: Rol[];
  activo: boolean;
  bloqueadoHasta?: string | null;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  /** Fecha ISO en que vence el token */
  expiraEn: string;
  usuario: Usuario;
}

/** Registro público de cuentas: no lleva roles, siempre se crea como Titular. */
export interface RegistroCuenta {
  nombre: string;
  email: string;
  password: string;
}

export interface UsuarioCrear {
  nombre: string;
  email: string;
  password: string;
  roles: Rol[];
}

export interface UsuarioActualizar {
  nombre: string;
  roles: Rol[];
  activo: boolean;
}

// ---------- Catálogos (M3: RF-13, RF-14, RF-15) ----------
export interface CategoriaEstablecimiento {
  idCategoriaEst: number;
  nombreCategoria: string;
  maxDirecciones: number;
}

export interface TipoEstablecimiento {
  idTipoEst: number;
  idCategoriaEst: number;
  nombreTipo: string;
  requiereInternamiento: boolean;
  alcanceAtencion: string;
  perfilDirector?: string | null;
  /** Años de vigencia de la autorización (RF-13) */
  plazoVigenciaAnios: number;
}

export interface TipoSolicitud {
  idTipoSolicitud: number;
  /** Autorización inicial, Renovación, Modificación */
  nombre: string;
  codigo: 'INICIAL' | 'RENOVACION' | 'MODIFICACION';
  /** Días calendario de plazo legal (decisión del equipo; ver src/README.md) */
  plazoLegal: number;
}

export interface Especialidad {
  idEspecialidad: number;
  nombreEspecialidad: string;
}

export interface Requisito {
  idRequisito: number;
  nombreRequisito: string;
  descripcion?: string | null;
  baseLegal?: string | null;
  obligatorio: boolean;
  /** Extensiones aceptadas, p. ej. ["pdf","jpg"] (RNF-13) */
  formatos: string[];
  tieneVigencia: boolean;
  idTipoEst: number;
  idTipoSolicitud: number;
  /** Versión del catálogo a la que pertenece (RF-15) */
  versionCatalogo: number;
}

export type RequisitoGuardar = Omit<Requisito, 'idRequisito' | 'versionCatalogo'>;

// ---------- M1: titular, establecimiento, sede ----------
export type TipoDocumento = 'DNI' | 'RUC' | 'CE';

export interface Titular {
  idTitular: number;
  tipoPersona: 'NATURAL' | 'JURIDICA';
  tipoDoc: TipoDocumento;
  numeroDoc: string;
  ruc: string;
  razonSocial: string;
  domicilioFiscal: string;
  telefono?: string | null;
  correo: string;
  representanteLegal?: {
    tipoDoc: TipoDocumento;
    numeroDoc: string;
    nombres: string;
    apellidos: string;
  } | null;
}

export type TitularGuardar = Omit<Titular, 'idTitular'>;

export interface Sede {
  idSede: number;
  nombre: string;
  direccion: string;
  departamento: string;
  provincia: string;
  distrito: string;
  ubigeo: string;
  /** Asignada por el sistema según la jurisdicción (RF-03) */
  autoridadCompetente: string;
}

export type SedeGuardar = Omit<Sede, 'idSede' | 'autoridadCompetente'>;

export type EstadoEstablecimiento = 'Registrado' | 'Autorizado' | 'NoAutorizado' | 'Suspendido';

export interface Establecimiento {
  idEstablecimiento: number;
  idTipoEst: number;
  nombreTipo: string;
  nombreCategoria: string;
  idTitular: number;
  razonSocialTitular: string;
  rucTitular: string;
  codigoIpress?: string | null;
  nombreEstablecimiento: string;
  directorMedico: { nombres: string; numeroColegiatura: string };
  servicios: string[];
  telefono?: string | null;
  email?: string | null;
  horarioAtencion?: string | null;
  estado: EstadoEstablecimiento;
  sedes: Sede[];
}

export interface EstablecimientoGuardar {
  idTipoEst: number;
  codigoIpress: string;
  nombreEstablecimiento: string;
  directorMedico: { nombres: string; numeroColegiatura: string };
  servicios: string[];
  telefono?: string;
  email?: string;
  horarioAtencion?: string;
  sedes: SedeGuardar[];
}

export interface FiltroEstablecimientos {
  nombre?: string;
  ruc?: string;
  idTipoEst?: number;
  idCategoriaEst?: number;
  departamento?: string;
  estado?: EstadoEstablecimiento | '';
}

export interface ValidacionRenipress {
  codigo: string;
  valido: boolean;
  nombreRegistrado?: string | null;
  mensaje: string;
  /** true si el servicio RENIPRESS no respondió y se continúa sin validar (RNF-18) */
  servicioNoDisponible?: boolean;
}

/** CUS-18: cambio de datos del establecimiento (RF-34) */
export type CampoCambio = 'titular' | 'direccion' | 'directorMedico' | 'servicios' | 'categoria';

export interface CambioDatos {
  idCambio: number;
  campo: CampoCambio;
  valorAnterior: string;
  valorNuevo: string;
  sustento: string;
  fecha: string;
  usuario: string;
}

export interface CambioDatosCrear {
  campo: CampoCambio;
  valorNuevo: string;
  sustento: string;
}

// ---------- M2: solicitudes / expedientes ----------
export type EstadoExpediente =
  | 'Registrado'
  | 'EnRevisionAdmisibilidad'
  | 'Admitido'
  | 'EnEvaluacion'
  | 'Observado'
  | 'Subsanado'
  | 'InspeccionProgramada'
  | 'Inspeccionado'
  | 'EnDecision'
  | 'Aprobado'
  | 'Denegado';

export interface ExpedienteResumen {
  idSolicitud: number;
  numeroExpediente: string;
  tipoSolicitud: string;
  establecimiento: string;
  sede: string;
  estado: EstadoExpediente;
  fechaPresentacion: string;
  fechaVencimientoPlazo?: string | null;
  evaluador?: string | null;
  /** Días que faltan para el vencimiento del plazo (negativo = vencido) (RF-36) */
  diasRestantes?: number | null;
}

export interface DocumentoMeta {
  idRequisito: number;
  /** Tipo documental: Plano, Fotografía, Certificado, Informe, Resolución, Otro (RF-16) */
  tipoDocumento: string;
  emisor: string;
  fechaEmision: string;
  fechaVencimiento?: string | null;
}

export interface Documento {
  idDocumento: number;
  idRequisito?: number | null;
  nombreRequisito?: string | null;
  nombreArchivo: string;
  tipoDocumento: string;
  emisor?: string | null;
  fechaEmision?: string | null;
  fechaVencimiento?: string | null;
  version: number;
  tamanoBytes: number;
  fechaCarga: string;
  /** Resultado de la evaluación documental (CUS-09) */
  conforme?: boolean | null;
}

export type Severidad = 'Leve' | 'Moderada' | 'Grave';
export type OrigenObservacion = 'Admisibilidad' | 'Documental' | 'Inspeccion';
export type EstadoObservacion = 'Pendiente' | 'Subsanada' | 'Levantada' | 'NoLevantada';

export interface Observacion {
  idObservacion: string;
  origen: OrigenObservacion;
  descripcion: string;
  severidad: Severidad;
  plazoDias: number;
  fechaRegistro: string;
  fechaLimite: string;
  estado: EstadoObservacion;
  subsanacion?: {
    comentario: string;
    fecha: string;
    evidencias: Documento[];
  } | null;
  verificacion?: {
    resultado: 'Levantada' | 'NoLevantada';
    comentario: string;
    fecha: string;
    usuario: string;
  } | null;
}

export interface ObservacionCrear {
  descripcion: string;
  severidad: Severidad;
  plazoDias: number;
}

export interface CambioEstado {
  estadoAnterior: EstadoExpediente | null;
  estadoNuevo: EstadoExpediente;
  fecha: string;
  usuario: string;
  motivo: string;
}

export interface InformeTecnico {
  conclusion: 'Favorable' | 'Desfavorable';
  resumen: string;
  recomendaciones?: string | null;
  fecha: string;
  evaluador: string;
}

export interface Decision {
  resultado: 'Aprobado' | 'Denegado';
  fundamento: string;
  numeroResolucion: string;
  fecha: string;
  autoridad: string;
  resolucion?: Documento | null;
}

export interface ExpedienteDetalle extends ExpedienteResumen {
  idEstablecimiento: number;
  idSede: number;
  idTipoSolicitud: number;
  codigoTipoSolicitud: TipoSolicitud['codigo'];
  idAutorizacionAnterior?: number | null;
  nombreTipoEstablecimiento: string;
  titular: string;
  versionCatalogo: number;
  idEvaluador?: number | null;
  documentos: Documento[];
  /** Requisitos con los que se presentó (RF-15) */
  requisitos: Requisito[];
  observaciones: Observacion[];
  inspecciones: Inspeccion[];
  informeTecnico?: InformeTecnico | null;
  decision?: Decision | null;
  historial: CambioEstado[];
}

export interface SolicitudCrear {
  idEstablecimiento: number;
  idSede: number;
  idTipoSolicitud: number;
  /** Obligatorio si es renovación (RF-12) */
  idAutorizacionAnterior?: number | null;
  documentos: DocumentoMeta[];
}

export interface SolicitudCreada {
  idSolicitud: number;
  numeroExpediente: string;
  estado: EstadoExpediente;
}

export interface AdmisibilidadRequest {
  resultado: 'Admitido' | 'Observado';
  motivo: string;
  /** Requisitos faltantes o incompletos si se observa */
  observaciones?: ObservacionCrear[];
}

export interface FiltroBandeja {
  estado?: EstadoExpediente | '';
  q?: string;
  soloVencidos?: boolean;
}

export interface EvaluacionDocumentalRequest {
  documentos: { idDocumento: number; conforme: boolean; comentario?: string }[];
  observaciones: ObservacionCrear[];
}

export interface VerificacionRequest {
  resultado: 'Levantada' | 'NoLevantada';
  comentario: string;
}

export interface InformeTecnicoRequest {
  conclusion: 'Favorable' | 'Desfavorable';
  resumen: string;
  recomendaciones?: string;
}

export interface DecisionRequest {
  resultado: 'Aprobado' | 'Denegado';
  fundamento: string;
  numeroResolucion: string;
  serviciosAutorizados: string[];
}

// ---------- M5: inspecciones (RF-20 a RF-23) ----------
export type EstadoInspeccion = 'Programada' | 'Reprogramada' | 'Realizada' | 'NoRealizada' | 'Cancelada';
export type ConclusionInspeccion = 'Conforme' | 'ConObservaciones' | 'NoConforme';

export interface ItemVerificacion {
  idItem: string;
  seccion: string;
  pregunta: string;
  respuesta?: 'SI' | 'NO' | 'NA' | null;
  comentario?: string | null;
}

export interface Inspeccion {
  idInspeccion: number;
  idSolicitud: number;
  numeroExpediente: string;
  establecimiento: string;
  sede: string;
  direccionSede: string;
  tipoInspeccion: 'Inicial' | 'Verificacion';
  fechaProgramada: string;
  inspectores: { id: number; nombre: string }[];
  estado: EstadoInspeccion;
  motivo?: string | null;
  conclusion?: ConclusionInspeccion | null;
  /** Lista de verificación (MongoDB, RF-22) */
  listaVerificacion: ItemVerificacion[];
  evidencias: Documento[];
}

export interface ProgramarInspeccionRequest {
  idSede: number;
  fechaProgramada: string;
  idInspectores: number[];
  tipoInspeccion: 'Inicial' | 'Verificacion';
}

export interface ReprogramarRequest {
  fechaProgramada: string;
  motivo: string;
}

export interface ResultadoInspeccionRequest {
  respuestas: { idItem: string; respuesta: 'SI' | 'NO' | 'NA'; comentario?: string }[];
  hallazgos: ObservacionCrear[];
  conclusion: ConclusionInspeccion;
}

// ---------- M8: autorizaciones (RF-32, RF-33) ----------
export type EstadoAutorizacion = 'Vigente' | 'PorVencer' | 'Vencida' | 'SinEfecto';

export interface Autorizacion {
  idAutorizacion: number;
  numeroAutorizacion: string;
  idEstablecimiento: number;
  establecimiento: string;
  idSede: number;
  sede: string;
  numeroResolucion: string;
  fechaEmision: string;
  fechaVencimiento: string;
  serviciosAutorizados: string[];
  estado: EstadoAutorizacion;
  diasParaVencer: number;
}

export interface AlertaDocumento {
  idDocumento: number;
  nombreArchivo: string;
  nombreRequisito?: string | null;
  numeroExpediente: string;
  establecimiento: string;
  fechaVencimiento: string;
  diasParaVencer: number;
}

// ---------- M9: consulta pública (RF-37, RF-38, RNF-10) ----------
/** Solo campos públicos: nunca datos personales, documentos ni hallazgos */
export interface EstablecimientoPublico {
  nombreEstablecimiento: string;
  direccion: string;
  distrito: string;
  provincia: string;
  departamento: string;
  categoria: string;
  tipo: string;
  numeroAutorizacion?: string | null;
  estadoAutorizacion: EstadoAutorizacion | 'SinAutorizacion';
  fechaVencimiento?: string | null;
  serviciosAutorizados: string[];
}

export interface FiltroPublico {
  nombre?: string;
  ruc?: string;
  distrito?: string;
  numeroAutorizacion?: string;
}

// ---------- Transversales: bitácora y reportes (RF-41, RF-42) ----------
export interface RegistroBitacora {
  id: number;
  fecha: string;
  usuario: string;
  accion: string;
  entidad: string;
  idEntidad: string;
  detalle?: string | null;
  ip?: string | null;
}

export interface FiltroBitacora {
  usuario?: string;
  accion?: string;
  desde?: string;
  hasta?: string;
  pagina?: number;
  tamanoPagina?: number;
}

export interface Pagina<T> {
  items: T[];
  total: number;
  pagina: number;
  tamanoPagina: number;
}

export interface ConteoReporte {
  clave: string;
  cantidad: number;
}

export interface TiempoAtencion {
  tipoSolicitud: string;
  expedientesResueltos: number;
  promedioDias: number;
  maximoDias: number;
  dentroDelPlazo: number;
}

export interface EventoLineaTiempo {
  fecha: string;
  titulo: string;
  detalle?: string | null;
  usuario?: string | null;
  tipo: 'estado' | 'documento' | 'observacion' | 'inspeccion' | 'decision' | 'cambio';
}

/** Formato de error de la API (ProblemDetails de ASP.NET Core, RFC 7807) */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errors?: Record<string, string[]>;
}
