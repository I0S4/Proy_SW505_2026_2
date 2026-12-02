// Base de datos en memoria de la API simulada. Solo para desarrollo y demostración:
// la API real usa SQL Server, MongoDB y MinIO.
import type {
  Autorizacion,
  CambioDatos,
  CategoriaEstablecimiento,
  Decision,
  Documento,
  Especialidad,
  Establecimiento,
  EstadoExpediente,
  CambioEstado,
  InformeTecnico,
  Inspeccion,
  Observacion,
  RegistroBitacora,
  Requisito,
  Rol,
  TipoEstablecimiento,
  TipoSolicitud,
  Titular,
} from '../api/types';

export interface UsuarioDb {
  id: number;
  nombre: string;
  email: string;
  roles: Rol[];
  activo: boolean;
  password: string;
  intentosFallidos: number;
  bloqueadoHasta: string | null;
}

export interface TitularDb extends Titular {
  idUsuario: number;
}

export type EstablecimientoDb = Omit<Establecimiento, 'nombreTipo' | 'nombreCategoria' | 'razonSocialTitular' | 'rucTitular'>;

export interface DocumentoDb extends Documento {
  idSolicitud: number | null;
  origen: 'Solicitud' | 'Subsanacion' | 'Inspeccion' | 'Resolucion';
  idObservacion?: string | null;
  idInspeccion?: number | null;
  /** false cuando una versión posterior lo reemplazó (RF-17) */
  vigente: boolean;
}

export interface ObservacionDb extends Omit<Observacion, 'subsanacion'> {
  subsanacion?: { comentario: string; fecha: string; idsEvidencias: number[] } | null;
}

export interface ExpedienteDb {
  idSolicitud: number;
  numeroExpediente: string;
  idEstablecimiento: number;
  idSede: number;
  idTipoSolicitud: number;
  idAutorizacionAnterior: number | null;
  idUsuarioSolicitante: number;
  fechaPresentacion: string;
  fechaVencimientoPlazo: string;
  estado: EstadoExpediente;
  idEvaluador: number | null;
  versionCatalogo: number;
  requisitos: Requisito[];
  observaciones: ObservacionDb[];
  informeTecnico: InformeTecnico | null;
  decision: (Omit<Decision, 'resolucion'> & { idResolucion: number | null }) | null;
  historial: CambioEstado[];
}

export type InspeccionDb = Omit<Inspeccion, 'numeroExpediente' | 'establecimiento' | 'sede' | 'direccionSede' | 'evidencias'>;

export type AutorizacionDb = Omit<Autorizacion, 'estado' | 'diasParaVencer' | 'establecimiento' | 'sede'> & {
  sinEfecto: boolean;
};

export interface CambioDb extends CambioDatos {
  idEstablecimiento: number;
}

export interface DB {
  seq: Record<string, number>;
  versionCatalogo: number;
  usuarios: UsuarioDb[];
  categorias: CategoriaEstablecimiento[];
  tipos: TipoEstablecimiento[];
  tiposSolicitud: TipoSolicitud[];
  especialidades: Especialidad[];
  /** Todas las versiones; `activo` marca las del catálogo vigente (RF-15) */
  requisitos: (Requisito & { activo: boolean })[];
  titulares: TitularDb[];
  establecimientos: EstablecimientoDb[];
  cambios: CambioDb[];
  expedientes: ExpedienteDb[];
  documentos: DocumentoDb[];
  inspecciones: InspeccionDb[];
  autorizaciones: AutorizacionDb[];
  bitacora: RegistroBitacora[];
}

export const PASSWORD_DEMO = 'Demo123!';
const STORAGE_KEY = 'as.mockdb.v1';

export function nextId(db: DB, entidad: string): number {
  db.seq[entidad] = (db.seq[entidad] ?? 0) + 1;
  return db.seq[entidad];
}

const DIA = 86_400_000;
export const isoDias = (dias: number, base = Date.now()) => new Date(base + dias * DIA).toISOString();
export const fechaDias = (dias: number, base = Date.now()) => isoDias(dias, base).slice(0, 10);

/** Autoridad competente según la jurisdicción de la sede (RF-03). */
export function autoridadCompetente(departamento: string, provincia: string): string {
  const dep = departamento.trim().toUpperCase();
  const prov = provincia.trim().toUpperCase();
  if (dep === 'LIMA' && prov === 'LIMA') return 'DIRIS Lima Centro';
  if (dep === 'CALLAO') return 'DIRESA Callao';
  if (dep === 'LIMA') return 'DIRESA Lima';
  const geresas = ['AREQUIPA', 'LA LIBERTAD', 'LAMBAYEQUE', 'CUSCO', 'LORETO'];
  const nombre = departamento.trim().replace(/\b\w/g, (c) => c.toUpperCase());
  return geresas.includes(dep) ? `GERESA ${nombre}` : `DIRESA ${nombre}`;
}

function crearRequisitos(db: DB) {
  const plantillas: {
    nombre: string;
    descripcion: string;
    baseLegal: string;
    obligatorio: boolean;
    formatos: string[];
    tieneVigencia: boolean;
    solo?: TipoSolicitud['codigo'][];
  }[] = [
    {
      nombre: 'Solicitud con carácter de declaración jurada',
      descripcion: 'Formato firmado por el titular o su representante legal.',
      baseLegal: 'D.S. 013-2006-SA, art. 8',
      obligatorio: true,
      formatos: ['pdf'],
      tieneVigencia: false,
    },
    {
      nombre: 'Plano de distribución arquitectónica',
      descripcion: 'Plano a escala firmado por arquitecto colegiado.',
      baseLegal: 'D.S. 013-2006-SA',
      obligatorio: true,
      formatos: ['pdf'],
      tieneVigencia: false,
      solo: ['INICIAL', 'MODIFICACION'],
    },
    {
      nombre: 'Certificado de Inspección Técnica de Seguridad en Edificaciones',
      descripcion: 'Certificado ITSE vigente emitido por la municipalidad.',
      baseLegal: 'Ley 28976',
      obligatorio: true,
      formatos: ['pdf'],
      tieneVigencia: true,
    },
    {
      nombre: 'Constancia de habilitación del director médico',
      descripcion: 'Emitida por el Colegio Médico del Perú.',
      baseLegal: 'Ley 26842, art. 37',
      obligatorio: true,
      formatos: ['pdf', 'jpg', 'png'],
      tieneVigencia: true,
    },
    {
      nombre: 'Copia de la autorización sanitaria anterior',
      descripcion: 'Resolución de la autorización que se renueva.',
      baseLegal: 'D.S. 013-2006-SA',
      obligatorio: true,
      formatos: ['pdf'],
      tieneVigencia: false,
      solo: ['RENOVACION'],
    },
    {
      nombre: 'Fotografías del local',
      descripcion: 'Fachada, sala de espera y consultorios.',
      baseLegal: '',
      obligatorio: false,
      formatos: ['jpg', 'png'],
      tieneVigencia: false,
    },
  ];
  for (const tipo of db.tipos) {
    for (const ts of db.tiposSolicitud) {
      for (const p of plantillas) {
        if (p.solo && !p.solo.includes(ts.codigo)) continue;
        db.requisitos.push({
          idRequisito: nextId(db, 'requisito'),
          nombreRequisito: p.nombre,
          descripcion: p.descripcion,
          baseLegal: p.baseLegal || null,
          obligatorio: p.obligatorio,
          formatos: p.formatos,
          tieneVigencia: p.tieneVigencia,
          idTipoEst: tipo.idTipoEst,
          idTipoSolicitud: ts.idTipoSolicitud,
          versionCatalogo: db.versionCatalogo,
          activo: true,
        });
      }
    }
  }
}

export function crearSemilla(): DB {
  const db: DB = {
    seq: {},
    versionCatalogo: 1,
    usuarios: [],
    categorias: [
      { idCategoriaEst: 1, nombreCategoria: 'I-3', maxDirecciones: 1 },
      { idCategoriaEst: 2, nombreCategoria: 'I-4', maxDirecciones: 2 },
      { idCategoriaEst: 3, nombreCategoria: 'II-1', maxDirecciones: 3 },
      { idCategoriaEst: 4, nombreCategoria: 'II-E', maxDirecciones: 3 },
    ],
    tipos: [
      { idTipoEst: 1, idCategoriaEst: 1, nombreTipo: 'Centro médico', requiereInternamiento: false, alcanceAtencion: 'Ambulatorio', perfilDirector: 'Médico cirujano', plazoVigenciaAnios: 3 },
      { idTipoEst: 2, idCategoriaEst: 1, nombreTipo: 'Policlínico', requiereInternamiento: false, alcanceAtencion: 'Ambulatorio', perfilDirector: 'Médico cirujano', plazoVigenciaAnios: 3 },
      { idTipoEst: 3, idCategoriaEst: 3, nombreTipo: 'Clínica', requiereInternamiento: true, alcanceAtencion: 'Ambulatorio e internamiento', perfilDirector: 'Médico especialista con 5 años de experiencia', plazoVigenciaAnios: 5 },
      { idTipoEst: 4, idCategoriaEst: 4, nombreTipo: 'Clínica especializada', requiereInternamiento: true, alcanceAtencion: 'Especializado', perfilDirector: 'Médico especialista en el área', plazoVigenciaAnios: 5 },
    ],
    tiposSolicitud: [
      { idTipoSolicitud: 1, nombre: 'Autorización inicial', codigo: 'INICIAL', plazoLegal: 30 },
      { idTipoSolicitud: 2, nombre: 'Renovación', codigo: 'RENOVACION', plazoLegal: 30 },
      { idTipoSolicitud: 3, nombre: 'Modificación', codigo: 'MODIFICACION', plazoLegal: 20 },
    ],
    especialidades: [
      'Medicina general', 'Pediatría', 'Ginecología y obstetricia', 'Cardiología', 'Odontología',
      'Laboratorio clínico', 'Diagnóstico por imágenes', 'Medicina interna', 'Cirugía general', 'Emergencia',
    ].map((n, i) => ({ idEspecialidad: i + 1, nombreEspecialidad: n })),
    requisitos: [],
    titulares: [],
    establecimientos: [],
    cambios: [],
    expedientes: [],
    documentos: [],
    inspecciones: [],
    autorizaciones: [],
    bitacora: [],
  };
  db.seq.requisito = 0;
  crearRequisitos(db);

  const usuarios: [string, string, Rol[]][] = [
    ['Administrador del sistema', 'admin@salud.gob.pe', ['Administrador']],
    ['Clínica San Gabriel S.A.C.', 'titular@demo.pe', ['Titular']],
    ['Nuevo titular de prueba', 'titular2@demo.pe', ['Titular']],
    ['Rosa Quispe (Mesa de partes)', 'mesa@salud.gob.pe', ['MesaPartes']],
    ['Dr. Carlos Medina (Evaluador)', 'evaluador@salud.gob.pe', ['Evaluador']],
    ['Lic. Ana Torres (Inspectora)', 'inspector@salud.gob.pe', ['Inspector']],
    ['Ing. Luis Rojas (Inspector)', 'inspector2@salud.gob.pe', ['Inspector']],
    ['Dra. Elena Vargas (Autoridad)', 'autoridad@salud.gob.pe', ['Autoridad']],
  ];
  for (const [nombre, email, roles] of usuarios) {
    db.usuarios.push({
      id: nextId(db, 'usuario'),
      nombre,
      email,
      roles,
      activo: true,
      password: PASSWORD_DEMO,
      intentosFallidos: 0,
      bloqueadoHasta: null,
    });
  }

  // Titular con un establecimiento ya autorizado, próximo a vencer (para RF-33 y CUS-17).
  db.titulares.push({
    idTitular: nextId(db, 'titular'),
    idUsuario: 2,
    tipoPersona: 'JURIDICA',
    tipoDoc: 'RUC',
    numeroDoc: '20100047218',
    ruc: '20100047218',
    razonSocial: 'Clínica San Gabriel S.A.C.',
    domicilioFiscal: 'Av. Arequipa 1450, Lince, Lima',
    telefono: '014711234',
    correo: 'titular@demo.pe',
    representanteLegal: { tipoDoc: 'DNI', numeroDoc: '41234567', nombres: 'Jorge', apellidos: 'Salazar Pérez' },
  });
  const sedeLince = {
    idSede: nextId(db, 'sede'),
    nombre: 'Sede principal',
    direccion: 'Av. Arequipa 1450',
    departamento: 'Lima',
    provincia: 'Lima',
    distrito: 'Lince',
    ubigeo: '150116',
    autoridadCompetente: autoridadCompetente('Lima', 'Lima'),
  };
  db.establecimientos.push({
    idEstablecimiento: nextId(db, 'establecimiento'),
    idTipoEst: 2,
    idTitular: 1,
    codigoIpress: '00012345',
    nombreEstablecimiento: 'Policlínico San Gabriel',
    directorMedico: { nombres: 'Dra. Patricia Huamán', numeroColegiatura: '045678' },
    servicios: ['Medicina general', 'Pediatría', 'Odontología'],
    telefono: '014711234',
    email: 'contacto@sangabriel.pe',
    horarioAtencion: 'Lun-Sáb 8:00-20:00',
    estado: 'Autorizado',
    sedes: [sedeLince],
  });
  db.autorizaciones.push({
    idAutorizacion: nextId(db, 'autorizacion'),
    numeroAutorizacion: 'AS-2023-000154',
    idEstablecimiento: 1,
    idSede: sedeLince.idSede,
    numeroResolucion: 'RD-0154-2023-DIRIS-LC',
    fechaEmision: fechaDias(-3 * 365 + 60),
    fechaVencimiento: fechaDias(60),
    serviciosAutorizados: ['Medicina general', 'Pediatría', 'Odontología'],
    sinEfecto: false,
  });

  // Otro establecimiento autorizado para la consulta pública.
  db.titulares.push({
    idTitular: nextId(db, 'titular'),
    idUsuario: 0,
    tipoPersona: 'JURIDICA',
    tipoDoc: 'RUC',
    numeroDoc: '20512345671',
    ruc: '20512345671',
    razonSocial: 'Servicios Médicos del Sur S.A.',
    domicilioFiscal: 'Calle Mercaderes 210, Arequipa',
    telefono: null,
    correo: 'contacto@medsur.pe',
    representanteLegal: null,
  });
  db.establecimientos.push({
    idEstablecimiento: nextId(db, 'establecimiento'),
    idTipoEst: 3,
    idTitular: 2,
    codigoIpress: '00023456',
    nombreEstablecimiento: 'Clínica Misti',
    directorMedico: { nombres: 'Dr. Raúl Chávez', numeroColegiatura: '032211' },
    servicios: ['Medicina interna', 'Cirugía general', 'Emergencia', 'Diagnóstico por imágenes'],
    telefono: '054221100',
    email: null,
    horarioAtencion: '24 horas',
    estado: 'Autorizado',
    sedes: [
      {
        idSede: nextId(db, 'sede'),
        nombre: 'Sede Cercado',
        direccion: 'Av. Ejército 820',
        departamento: 'Arequipa',
        provincia: 'Arequipa',
        distrito: 'Yanahuara',
        ubigeo: '040126',
        autoridadCompetente: autoridadCompetente('Arequipa', 'Arequipa'),
      },
    ],
  });
  db.autorizaciones.push({
    idAutorizacion: nextId(db, 'autorizacion'),
    numeroAutorizacion: 'AS-2024-000311',
    idEstablecimiento: 2,
    idSede: 2,
    numeroResolucion: 'RG-0311-2024-GERESA-AR',
    fechaEmision: fechaDias(-400),
    fechaVencimiento: fechaDias(5 * 365 - 400),
    serviciosAutorizados: ['Medicina interna', 'Cirugía general', 'Emergencia', 'Diagnóstico por imágenes'],
    sinEfecto: false,
  });

  db.bitacora.push({
    id: nextId(db, 'bitacora'),
    fecha: isoDias(-1),
    usuario: 'sistema',
    accion: 'INICIALIZAR',
    entidad: 'Sistema',
    idEntidad: '-',
    detalle: 'Catálogos iniciales y usuario administrador creados',
    ip: null,
  });
  return db;
}

// ---------- Persistencia en el navegador (solo modo simulado) ----------
function storage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function cargar(): DB {
  try {
    const raw = storage()?.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as DB;
  } catch {
    /* datos corruptos: se regenera la semilla */
  }
  return crearSemilla();
}

export function guardar(db: DB) {
  try {
    storage()?.setItem(STORAGE_KEY, JSON.stringify(db));
  } catch {
    /* sin almacenamiento: los datos viven solo en memoria */
  }
}

export function borrarPersistencia() {
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    /* ignorar */
  }
}
