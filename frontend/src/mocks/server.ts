// API simulada que cumple docs/contrato-api.md. Reproduce las reglas principales
// (estados del expediente, RF-30, RNF-02, versiones de documentos) para desarrollar
// y demostrar el frontend sin backend. NO es la implementación de referencia del negocio:
// esa vive en AutorizacionSanitaria.Negocio (Integrante 2).
import type { MockFetch } from '../api/client';
import type * as T from '../api/types';
import { ETIQUETA_ESTADO } from '../domain/estados';
import {
  autoridadCompetente,
  borrarPersistencia,
  cargar,
  crearSemilla,
  fechaDias,
  guardar,
  isoDias,
  nextId,
  type DB,
  type DocumentoDb,
  type ExpedienteDb,
  type InspeccionDb,
  type ObservacionDb,
  type UsuarioDb,
} from './db';

class HttpError extends Error {
  constructor(
    public status: number,
    public detail: string,
    public errors?: Record<string, string[]>,
  ) {
    super(detail);
  }
}

const DIA = 86_400_000;
const MAX_INTENTOS = 5; // RNF-02
const MINUTOS_BLOQUEO = 15;
const TOKEN_MINUTOS = 30;
const MAX_BYTES = 10 * 1024 * 1024; // RNF-12

let db: DB = cargar();
const archivos = new Map<number, Blob>(); // contenido real solo en memoria

export function reiniciarMock(persistir = true) {
  db = crearSemilla();
  archivos.clear();
  if (persistir) guardar(db);
  else borrarPersistencia();
}

// ---------- utilidades ----------
const ahora = () => new Date().toISOString();
const diasEntre = (desde: string, hasta: string) => Math.floor((Date.parse(hasta) - Date.parse(desde)) / DIA);

function usuarioDe(token: string | null): UsuarioDb | null {
  if (!token?.startsWith('mock.')) return null;
  const [, id, exp] = token.split('.');
  if (Number(exp) < Date.now()) return null;
  return db.usuarios.find((u) => u.id === Number(id) && u.activo) ?? null;
}

function publico(u: UsuarioDb): T.Usuario {
  return { id: u.id, nombre: u.nombre, email: u.email, roles: u.roles, activo: u.activo, bloqueadoHasta: u.bloqueadoHasta };
}

function bitacora(u: UsuarioDb | null, accion: string, entidad: string, idEntidad: string | number, detalle?: string) {
  // RNF-07: solo inserción. RNF-11: el detalle no lleva datos personales.
  db.bitacora.push({
    id: nextId(db, 'bitacora'),
    fecha: ahora(),
    usuario: u?.email ?? 'anónimo',
    accion,
    entidad,
    idEntidad: String(idEntidad),
    detalle: detalle ?? null,
    ip: '127.0.0.1',
  });
}

function notificar(u: UsuarioDb | null, destinatario: string, asunto: string, idEntidad: string | number) {
  // Simula el adaptador de notificaciones (Mailpit en la API real, RF-40).
  bitacora(u, 'NOTIFICAR', 'Notificacion', idEntidad, `${asunto} → ${destinatario}`);
}

function requerir<V>(valor: V | undefined | null, msg = 'No se encontró el recurso solicitado.'): V {
  if (valor === undefined || valor === null) throw new HttpError(404, msg);
  return valor;
}

function validar(errores: Record<string, string | null | false | undefined>) {
  const e: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(errores)) if (v) e[k] = [v];
  if (Object.keys(e).length) throw new HttpError(400, Object.values(e)[0][0], e);
}

function leerForm(body: unknown): { datos: Record<string, unknown>; files: File[] } {
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    let datos: Record<string, unknown>;
    try {
      datos = JSON.parse(String(body.get('datos') ?? '{}'));
    } catch {
      throw new HttpError(400, 'El campo "datos" debe ser un JSON válido.');
    }
    const files = body.getAll('archivos').filter((f): f is File => typeof f !== 'string');
    return { datos, files };
  }
  return { datos: (body ?? {}) as Record<string, unknown>, files: [] };
}

function guardarArchivo(
  f: File,
  base: Omit<DocumentoDb, 'idDocumento' | 'nombreArchivo' | 'tamanoBytes' | 'fechaCarga' | 'version' | 'vigente'> & {
    version?: number;
  },
  formatos?: string[],
): DocumentoDb {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? '';
  if (formatos && formatos.length && !formatos.includes(ext)) {
    throw new HttpError(400, `El archivo ${f.name} tiene un formato no permitido (${formatos.join(', ')}).`);
  }
  if (f.size > MAX_BYTES) throw new HttpError(413, `El archivo ${f.name} supera los 10 MB.`);
  const doc: DocumentoDb = {
    ...base,
    idDocumento: nextId(db, 'documento'),
    nombreArchivo: f.name,
    tamanoBytes: f.size,
    fechaCarga: ahora(),
    version: base.version ?? 1,
    vigente: true,
  };
  db.documentos.push(doc);
  archivos.set(doc.idDocumento, f);
  return doc;
}

function aDocumento(d: DocumentoDb): T.Documento {
  const { idSolicitud: _s, origen: _o, idObservacion: _ob, idInspeccion: _i, vigente: _v, ...doc } = d;
  return doc;
}

function titularDeUsuario(u: UsuarioDb) {
  return db.titulares.find((t) => t.idUsuario === u.id) ?? null;
}

function establecimientoDto(e: DB['establecimientos'][number]): T.Establecimiento {
  const tipo = db.tipos.find((t) => t.idTipoEst === e.idTipoEst);
  const cat = db.categorias.find((c) => c.idCategoriaEst === tipo?.idCategoriaEst);
  const tit = db.titulares.find((t) => t.idTitular === e.idTitular);
  return {
    ...e,
    nombreTipo: tipo?.nombreTipo ?? '',
    nombreCategoria: cat?.nombreCategoria ?? '',
    razonSocialTitular: tit?.razonSocial ?? '',
    rucTitular: tit?.ruc ?? '',
  };
}

function estadoAutorizacion(a: DB['autorizaciones'][number]): { estado: T.EstadoAutorizacion; dias: number } {
  const dias = Math.ceil((Date.parse(a.fechaVencimiento + 'T23:59:59') - Date.now()) / DIA);
  if (a.sinEfecto) return { estado: 'SinEfecto', dias };
  if (dias < 0) return { estado: 'Vencida', dias };
  if (dias <= 90) return { estado: 'PorVencer', dias };
  return { estado: 'Vigente', dias };
}

function autorizacionDto(a: DB['autorizaciones'][number]): T.Autorizacion {
  const est = requerir(db.establecimientos.find((e) => e.idEstablecimiento === a.idEstablecimiento));
  const sede = est.sedes.find((s) => s.idSede === a.idSede);
  const { estado, dias } = estadoAutorizacion(a);
  const { sinEfecto: _s, ...resto } = a;
  return { ...resto, establecimiento: est.nombreEstablecimiento, sede: sede?.nombre ?? '', estado, diasParaVencer: dias };
}

function inspeccionDto(i: InspeccionDb): T.Inspeccion {
  const exp = requerir(db.expedientes.find((x) => x.idSolicitud === i.idSolicitud));
  const est = requerir(db.establecimientos.find((e) => e.idEstablecimiento === exp.idEstablecimiento));
  const sede = est.sedes.find((s) => s.idSede === exp.idSede);
  return {
    ...i,
    numeroExpediente: exp.numeroExpediente,
    establecimiento: est.nombreEstablecimiento,
    sede: sede?.nombre ?? '',
    direccionSede: sede ? `${sede.direccion}, ${sede.distrito}` : '',
    evidencias: db.documentos.filter((d) => d.idInspeccion === i.idInspeccion).map(aDocumento),
  };
}

function observacionDto(o: ObservacionDb): T.Observacion {
  return {
    ...o,
    subsanacion: o.subsanacion
      ? {
          comentario: o.subsanacion.comentario,
          fecha: o.subsanacion.fecha,
          evidencias: db.documentos.filter((d) => o.subsanacion!.idsEvidencias.includes(d.idDocumento)).map(aDocumento),
        }
      : null,
  };
}

function resumen(x: ExpedienteDb): T.ExpedienteResumen {
  const est = db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento);
  const sede = est?.sedes.find((s) => s.idSede === x.idSede);
  const ts = db.tiposSolicitud.find((t) => t.idTipoSolicitud === x.idTipoSolicitud);
  const ev = db.usuarios.find((u) => u.id === x.idEvaluador);
  const final = x.estado === 'Aprobado' || x.estado === 'Denegado';
  return {
    idSolicitud: x.idSolicitud,
    numeroExpediente: x.numeroExpediente,
    tipoSolicitud: ts?.nombre ?? '',
    establecimiento: est?.nombreEstablecimiento ?? '',
    sede: sede?.nombre ?? '',
    estado: x.estado,
    fechaPresentacion: x.fechaPresentacion,
    fechaVencimientoPlazo: x.fechaVencimientoPlazo,
    evaluador: ev?.nombre ?? null,
    diasRestantes: final ? null : Math.ceil((Date.parse(x.fechaVencimientoPlazo + 'T23:59:59') - Date.now()) / DIA),
  };
}

function detalle(x: ExpedienteDb): T.ExpedienteDetalle {
  const est = requerir(db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento));
  const tipo = db.tipos.find((t) => t.idTipoEst === est.idTipoEst);
  const tit = db.titulares.find((t) => t.idTitular === est.idTitular);
  const ts = requerir(db.tiposSolicitud.find((t) => t.idTipoSolicitud === x.idTipoSolicitud));
  const resol = x.decision?.idResolucion ? db.documentos.find((d) => d.idDocumento === x.decision!.idResolucion) : null;
  return {
    ...resumen(x),
    idEstablecimiento: x.idEstablecimiento,
    idSede: x.idSede,
    idTipoSolicitud: x.idTipoSolicitud,
    codigoTipoSolicitud: ts.codigo,
    idAutorizacionAnterior: x.idAutorizacionAnterior,
    nombreTipoEstablecimiento: tipo?.nombreTipo ?? '',
    titular: tit?.razonSocial ?? '',
    versionCatalogo: x.versionCatalogo,
    idEvaluador: x.idEvaluador,
    documentos: db.documentos
      .filter((d) => d.idSolicitud === x.idSolicitud && d.vigente && (d.origen === 'Solicitud' || d.origen === 'Subsanacion'))
      .map(aDocumento),
    requisitos: x.requisitos,
    observaciones: x.observaciones.map(observacionDto),
    inspecciones: db.inspecciones.filter((i) => i.idSolicitud === x.idSolicitud).map(inspeccionDto),
    informeTecnico: x.informeTecnico,
    decision: x.decision ? { ...x.decision, resolucion: resol ? aDocumento(resol) : null } : null,
    historial: x.historial,
  };
}

function cambiarEstado(x: ExpedienteDb, nuevo: T.EstadoExpediente, u: UsuarioDb, motivo: string) {
  // RF-10: cada cambio registra fecha, usuario y motivo.
  x.historial.push({ estadoAnterior: x.estado, estadoNuevo: nuevo, fecha: ahora(), usuario: u.nombre, motivo });
  bitacora(u, 'CAMBIAR_ESTADO', 'Solicitud', x.numeroExpediente, `${x.estado} → ${nuevo}`);
  x.estado = nuevo;
}

function exigirEstado(x: ExpedienteDb, ...estados: T.EstadoExpediente[]) {
  if (!estados.includes(x.estado)) {
    throw new HttpError(409, `El expediente está en estado "${x.estado}" y no admite esta operación.`);
  }
}

function expedienteVisible(x: ExpedienteDb, u: UsuarioDb): boolean {
  if (u.roles.some((r) => r !== 'Titular')) return true;
  const tit = titularDeUsuario(u);
  const est = db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento);
  return !!tit && est?.idTitular === tit.idTitular;
}

function getExpediente(id: number, u: UsuarioDb) {
  const x = requerir(db.expedientes.find((e) => e.idSolicitud === id), 'No se encontró el expediente.');
  if (!expedienteVisible(x, u)) throw new HttpError(403, 'No tiene acceso a este expediente.');
  return x;
}

function correoTitularDe(x: ExpedienteDb) {
  const est = db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento);
  return db.titulares.find((t) => t.idTitular === est?.idTitular)?.correo ?? 'titular';
}

function crearObservaciones(x: ExpedienteDb, origen: T.OrigenObservacion, obs: T.ObservacionCrear[] = []) {
  for (const o of obs) {
    validar({ descripcion: !o.descripcion?.trim() && 'La descripción de la observación es obligatoria.' });
    x.observaciones.push({
      idObservacion: `OBS-${nextId(db, 'observacion').toString().padStart(4, '0')}`,
      origen,
      descripcion: o.descripcion.trim(),
      severidad: o.severidad,
      plazoDias: o.plazoDias,
      fechaRegistro: ahora(),
      fechaLimite: fechaDias(o.plazoDias),
      estado: 'Pendiente',
      subsanacion: null,
      verificacion: null,
    });
  }
}

const abiertas = (x: ExpedienteDb) => x.observaciones.filter((o) => o.estado !== 'Levantada');

/** RF-22: lista de verificación según tipo y categoría (en la API real viene de MongoDB). */
function listaVerificacion(x: ExpedienteDb): T.ItemVerificacion[] {
  const est = requerir(db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento));
  const tipo = db.tipos.find((t) => t.idTipoEst === est.idTipoEst);
  const items: [string, string][] = [
    ['Infraestructura', 'La señalización de rutas de evacuación es visible'],
    ['Infraestructura', 'Los servicios higiénicos son accesibles para personas con discapacidad'],
    ['Infraestructura', 'La distribución de ambientes coincide con el plano presentado'],
    ['Recursos humanos', 'El director médico está presente o designó reemplazo'],
    ['Recursos humanos', 'El personal asistencial cuenta con habilitación vigente'],
    ['Equipamiento', 'Los equipos biomédicos tienen mantenimiento vigente'],
    ['Bioseguridad', 'Existe manejo diferenciado de residuos sólidos hospitalarios'],
    ['Bioseguridad', 'Se cuenta con lavamanos y insumos de higiene en cada consultorio'],
    ['Documentación', 'Se exhibe la relación de servicios y horario de atención'],
  ];
  if (tipo?.requiereInternamiento) {
    items.push(
      ['Internamiento', 'Las salas de hospitalización cumplen el área mínima por cama'],
      ['Internamiento', 'Existe estación de enfermería por cada unidad de hospitalización'],
      ['Emergencia', 'El tópico de emergencia cuenta con coche de paro equipado'],
    );
  }
  for (const s of est.servicios) {
    if (s === 'Diagnóstico por imágenes') items.push(['Radiología', 'Cuenta con licencia del IPEN y blindaje en sala de rayos X']);
    if (s === 'Laboratorio clínico') items.push(['Laboratorio', 'Lleva registro de toma y procesamiento de muestras']);
  }
  return items.map(([seccion, pregunta], i) => ({ idItem: `IT-${i + 1}`, seccion, pregunta, respuesta: null, comentario: null }));
}

// ---------- enrutador ----------
type Ctx = { u: UsuarioDb; params: string[]; query: URLSearchParams; body: unknown };
type Handler = (c: Ctx) => unknown;
interface Ruta {
  method: string;
  patron: RegExp;
  /** null = público (sin token) */
  roles: T.Rol[] | 'auth' | null;
  handler: Handler;
}

const rutas: Ruta[] = [];
function ruta(method: string, path: string, roles: Ruta['roles'], handler: Handler) {
  const patron = new RegExp('^' + path.replace(/:\w+/g, '([^/]+)') + '$');
  rutas.push({ method, patron, roles, handler });
}

const TODOS_INTERNOS: T.Rol[] = ['MesaPartes', 'Evaluador', 'Inspector', 'Autoridad', 'Administrador'];

// ----- Salud (la API real la expone el Integrante 3 con health checks) -----
ruta('GET', '/health', null, () => ({ status: 'Healthy' }));

// ----- Seguridad -----
ruta('POST', '/auth/login', null, ({ body }) => {
  const { email, password } = (body ?? {}) as T.LoginRequest;
  validar({ email: !email && 'Ingrese su correo.', password: !password && 'Ingrese su contraseña.' });
  const u = db.usuarios.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
  if (u?.bloqueadoHasta && Date.parse(u.bloqueadoHasta) > Date.now()) {
    throw new HttpError(423, `La cuenta está bloqueada hasta las ${new Date(u.bloqueadoHasta).toLocaleTimeString('es-PE')} por intentos fallidos.`);
  }
  if (!u || !u.activo || u.password !== password) {
    if (u) {
      u.intentosFallidos++;
      bitacora(u, 'LOGIN_FALLIDO', 'Usuario', u.id, `Intento ${u.intentosFallidos}`);
      if (u.intentosFallidos >= MAX_INTENTOS) {
        u.bloqueadoHasta = isoDias(MINUTOS_BLOQUEO / 1440);
        u.intentosFallidos = 0;
        bitacora(u, 'BLOQUEAR_CUENTA', 'Usuario', u.id, 'Bloqueo temporal por 5 intentos fallidos');
        throw new HttpError(423, 'La cuenta se bloqueó temporalmente por 5 intentos fallidos. Intente en 15 minutos.');
      }
    }
    throw new HttpError(401, 'Correo o contraseña incorrectos.');
  }
  u.intentosFallidos = 0;
  u.bloqueadoHasta = null;
  const exp = Date.now() + TOKEN_MINUTOS * 60_000;
  bitacora(u, 'LOGIN', 'Usuario', u.id);
  return { token: `mock.${u.id}.${exp}`, expiraEn: new Date(exp).toISOString(), usuario: publico(u) } satisfies T.LoginResponse;
});
/** Registro público de cuentas: siempre Titular, aunque el cuerpo traiga otros roles (RNF-04). */
ruta('POST', '/auth/registro', null, ({ body }) => {
  const b = (body ?? {}) as T.RegistroCuenta;
  validar({
    nombre: !b.nombre?.trim() && 'El nombre es obligatorio.',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email ?? '') && 'Correo no válido.',
    password:
      !(/.{8,}/.test(b.password ?? '') && /[A-Z]/.test(b.password ?? '') && /[a-z]/.test(b.password ?? '') && /\d/.test(b.password ?? '') && /[^A-Za-z0-9]/.test(b.password ?? '')) &&
      'La contraseña debe tener al menos 8 caracteres, con mayúscula, minúscula, número y símbolo.',
  });
  const email = b.email.trim();
  if (db.usuarios.some((x) => x.email.toLowerCase() === email.toLowerCase())) {
    throw new HttpError(409, 'Ya existe una cuenta con ese correo. Inicie sesión o use otro correo.');
  }
  const u: UsuarioDb = { id: nextId(db, 'usuario'), nombre: b.nombre.trim(), email, roles: ['Titular'], activo: true, password: b.password, intentosFallidos: 0, bloqueadoHasta: null };
  db.usuarios.push(u);
  bitacora(u, 'REGISTRO', 'Usuario', u.id, 'Cuenta de titular creada por el propio usuario');
  const exp = Date.now() + TOKEN_MINUTOS * 60_000;
  return { token: `mock.${u.id}.${exp}`, expiraEn: new Date(exp).toISOString(), usuario: publico(u) } satisfies T.LoginResponse;
});
ruta('POST', '/auth/logout', 'auth', ({ u }) => {
  bitacora(u, 'LOGOUT', 'Usuario', u.id);
});
ruta('GET', '/auth/me', 'auth', ({ u }) => publico(u));

// ----- Usuarios (CUS-02) -----
ruta('GET', '/usuarios', TODOS_INTERNOS, ({ query }) => {
  const rol = query.get('rol') as T.Rol | null;
  return db.usuarios.filter((u) => !rol || (u.roles.includes(rol) && u.activo)).map(publico);
});
ruta('POST', '/usuarios', ['Administrador'], ({ u, body }) => {
  const b = body as T.UsuarioCrear;
  validar({
    nombre: !b.nombre?.trim() && 'El nombre es obligatorio.',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.email ?? '') && 'Correo no válido.',
    password: (b.password ?? '').length < 8 && 'La contraseña debe tener al menos 8 caracteres.',
    roles: !b.roles?.length && 'Seleccione al menos un rol.',
  });
  if (db.usuarios.some((x) => x.email.toLowerCase() === b.email.toLowerCase())) {
    throw new HttpError(409, 'Ya existe un usuario con ese correo.');
  }
  const nuevo: UsuarioDb = { id: nextId(db, 'usuario'), nombre: b.nombre, email: b.email, roles: b.roles, activo: true, password: b.password, intentosFallidos: 0, bloqueadoHasta: null };
  db.usuarios.push(nuevo);
  bitacora(u, 'CREAR', 'Usuario', nuevo.id, `Roles: ${b.roles.join(', ')}`);
  return publico(nuevo);
});
ruta('PUT', '/usuarios/:id', ['Administrador'], ({ u, params, body }) => {
  const b = body as T.UsuarioActualizar;
  const x = requerir(db.usuarios.find((y) => y.id === Number(params[0])));
  validar({ roles: !b.roles?.length && 'Seleccione al menos un rol.' });
  if (x.id === u.id && (!b.activo || !b.roles.includes('Administrador'))) {
    throw new HttpError(409, 'No puede desactivarse ni quitarse el rol de administrador a sí mismo.');
  }
  Object.assign(x, { nombre: b.nombre, roles: b.roles, activo: b.activo });
  bitacora(u, 'MODIFICAR', 'Usuario', x.id, `Roles: ${b.roles.join(', ')}; activo: ${b.activo}`);
  return publico(x);
});
ruta('POST', '/usuarios/:id/desbloquear', ['Administrador'], ({ u, params }) => {
  const x = requerir(db.usuarios.find((y) => y.id === Number(params[0])));
  x.bloqueadoHasta = null;
  x.intentosFallidos = 0;
  bitacora(u, 'DESBLOQUEAR', 'Usuario', x.id);
});

// ----- Catálogos (CUS-05) -----
ruta('GET', '/catalogos/categorias', 'auth', () => db.categorias);
ruta('GET', '/catalogos/tipos-establecimiento', 'auth', () => db.tipos);
ruta('PUT', '/catalogos/tipos-establecimiento/:id', ['Administrador'], ({ u, params, body }) => {
  const t = requerir(db.tipos.find((x) => x.idTipoEst === Number(params[0])));
  const plazo = Number((body as { plazoVigenciaAnios: number }).plazoVigenciaAnios);
  validar({ plazoVigenciaAnios: !(plazo >= 1 && plazo <= 10) && 'El plazo de vigencia debe estar entre 1 y 10 años.' });
  t.plazoVigenciaAnios = plazo;
  bitacora(u, 'MODIFICAR', 'TipoEstablecimiento', t.idTipoEst, `Vigencia: ${plazo} años`);
  return t;
});
ruta('GET', '/catalogos/tipos-solicitud', 'auth', () => db.tiposSolicitud);
ruta('GET', '/catalogos/especialidades', 'auth', () => db.especialidades);
ruta('GET', '/catalogos/requisitos', 'auth', ({ query }) => {
  const te = Number(query.get('idTipoEst')) || null;
  const ts = Number(query.get('idTipoSolicitud')) || null;
  return db.requisitos
    .filter((r) => r.activo && (!te || r.idTipoEst === te) && (!ts || r.idTipoSolicitud === ts))
    .map(({ activo: _a, ...r }) => r);
});
function validarRequisito(b: T.RequisitoGuardar) {
  validar({
    nombreRequisito: !b.nombreRequisito?.trim() && 'El nombre es obligatorio.',
    formatos: !b.formatos?.length && 'Indique al menos un formato aceptado.',
    idTipoEst: !db.tipos.some((t) => t.idTipoEst === b.idTipoEst) && 'Tipo de establecimiento no válido.',
    idTipoSolicitud: !db.tiposSolicitud.some((t) => t.idTipoSolicitud === b.idTipoSolicitud) && 'Procedimiento no válido.',
  });
}
ruta('POST', '/catalogos/requisitos', ['Administrador'], ({ u, body }) => {
  const b = body as T.RequisitoGuardar;
  validarRequisito(b);
  db.versionCatalogo++;
  const r = { ...b, idRequisito: nextId(db, 'requisito'), versionCatalogo: db.versionCatalogo, activo: true };
  db.requisitos.push(r);
  bitacora(u, 'CREAR', 'Requisito', r.idRequisito, `Catálogo v${db.versionCatalogo}`);
  const { activo: _a, ...dto } = r;
  return dto;
});
ruta('PUT', '/catalogos/requisitos/:id', ['Administrador'], ({ u, params, body }) => {
  // RF-15: no se modifica en sitio; se desactiva y se crea una nueva versión.
  const b = body as T.RequisitoGuardar;
  validarRequisito(b);
  const ant = requerir(db.requisitos.find((r) => r.idRequisito === Number(params[0]) && r.activo));
  ant.activo = false;
  db.versionCatalogo++;
  const r = { ...b, idRequisito: nextId(db, 'requisito'), versionCatalogo: db.versionCatalogo, activo: true };
  db.requisitos.push(r);
  bitacora(u, 'MODIFICAR', 'Requisito', r.idRequisito, `Reemplaza ${ant.idRequisito}; catálogo v${db.versionCatalogo}`);
  const { activo: _a, ...dto } = r;
  return dto;
});
ruta('DELETE', '/catalogos/requisitos/:id', ['Administrador'], ({ u, params }) => {
  const r = requerir(db.requisitos.find((x) => x.idRequisito === Number(params[0]) && x.activo));
  r.activo = false;
  db.versionCatalogo++;
  bitacora(u, 'DESACTIVAR', 'Requisito', r.idRequisito, `Catálogo v${db.versionCatalogo}`);
});

// ----- Titular (CUS-03) -----
function validarTitular(b: T.TitularGuardar) {
  validar({
    ruc: !/^(10|15|16|17|20)\d{9}$/.test(b.ruc ?? '') && 'RUC no válido.',
    razonSocial: !b.razonSocial?.trim() && 'La razón social es obligatoria.',
    domicilioFiscal: !b.domicilioFiscal?.trim() && 'El domicilio fiscal es obligatorio.',
    correo: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(b.correo ?? '') && 'Correo no válido.',
    representanteLegal:
      b.tipoPersona === 'JURIDICA' && !b.representanteLegal?.numeroDoc && 'La persona jurídica debe indicar su representante legal.',
  });
}
ruta('GET', '/titulares/me', ['Titular'], ({ u }) => {
  const t = requerir(titularDeUsuario(u), 'Aún no ha registrado sus datos de titular.');
  const { idUsuario: _i, ...dto } = t;
  return dto;
});
ruta('POST', '/titulares', ['Titular'], ({ u, body }) => {
  const b = body as T.TitularGuardar;
  validarTitular(b);
  if (titularDeUsuario(u)) throw new HttpError(409, 'Ya registró sus datos de titular.');
  if (db.titulares.some((t) => t.ruc === b.ruc)) throw new HttpError(409, 'Ya existe un titular con ese RUC.');
  const t = { ...b, idTitular: nextId(db, 'titular'), idUsuario: u.id };
  db.titulares.push(t);
  bitacora(u, 'CREAR', 'Titular', t.idTitular);
  const { idUsuario: _i, ...dto } = t;
  return dto;
});
ruta('PUT', '/titulares/me', ['Titular'], ({ u, body }) => {
  const b = body as T.TitularGuardar;
  validarTitular(b);
  const t = requerir(titularDeUsuario(u));
  Object.assign(t, b);
  bitacora(u, 'MODIFICAR', 'Titular', t.idTitular);
  const { idUsuario: _i, ...dto } = t;
  return dto;
});

// ----- Establecimientos (CUS-04, CUS-18, CUS-24, RF-06) -----
ruta('POST', '/renipress/validar', 'auth', ({ u, body }) => {
  // CUS-24 simulado: códigos que terminan en 0 no existen en RENIPRESS; "99999999" simula caída del servicio.
  const codigo = String((body as { codigo: string }).codigo ?? '');
  let r: T.ValidacionRenipress;
  if (!/^\d{8}$/.test(codigo)) r = { codigo, valido: false, mensaje: 'El código debe tener 8 dígitos.' };
  else if (codigo === '99999999')
    r = { codigo, valido: false, servicioNoDisponible: true, mensaje: 'El servicio RENIPRESS no respondió. Puede continuar; el código se validará después.' };
  else if (codigo.endsWith('0')) r = { codigo, valido: false, mensaje: 'El código no figura en RENIPRESS.' };
  else if (db.establecimientos.some((e) => e.codigoIpress === codigo))
    r = { codigo, valido: false, mensaje: 'El código ya está asociado a otro establecimiento del sistema.' };
  else r = { codigo, valido: true, nombreRegistrado: `IPRESS ${codigo}`, mensaje: 'Código válido en RENIPRESS.' };
  bitacora(u, 'VALIDAR_RENIPRESS', 'Establecimiento', codigo, r.valido ? 'válido' : r.mensaje);
  return r;
});
ruta('GET', '/establecimientos', TODOS_INTERNOS, ({ query }) => {
  const q = (k: string) => (query.get(k) ?? '').trim().toLowerCase();
  return db.establecimientos
    .map(establecimientoDto)
    .filter(
      (e) =>
        (!q('nombre') || e.nombreEstablecimiento.toLowerCase().includes(q('nombre'))) &&
        (!q('ruc') || e.rucTitular.includes(q('ruc'))) &&
        (!query.get('idTipoEst') || e.idTipoEst === Number(query.get('idTipoEst'))) &&
        (!query.get('idCategoriaEst') ||
          db.tipos.find((t) => t.idTipoEst === e.idTipoEst)?.idCategoriaEst === Number(query.get('idCategoriaEst'))) &&
        (!q('departamento') || e.sedes.some((s) => s.departamento.toLowerCase().includes(q('departamento')))) &&
        (!query.get('estado') || e.estado === query.get('estado')),
    );
});
ruta('GET', '/establecimientos/mios', ['Titular'], ({ u }) => {
  const t = titularDeUsuario(u);
  return t ? db.establecimientos.filter((e) => e.idTitular === t.idTitular).map(establecimientoDto) : [];
});
function getEstablecimiento(id: number, u: UsuarioDb) {
  const e = requerir(db.establecimientos.find((x) => x.idEstablecimiento === id), 'No se encontró el establecimiento.');
  if (!u.roles.some((r) => r !== 'Titular') && titularDeUsuario(u)?.idTitular !== e.idTitular) {
    throw new HttpError(403, 'No tiene acceso a este establecimiento.');
  }
  return e;
}
ruta('GET', '/establecimientos/:id', 'auth', ({ u, params }) => establecimientoDto(getEstablecimiento(Number(params[0]), u)));
function validarSede(s: T.SedeGuardar, i: number) {
  validar({
    [`sedes[${i}].direccion`]: !s.direccion?.trim() && 'La dirección de la sede es obligatoria.',
    [`sedes[${i}].distrito`]: !s.distrito?.trim() && 'El distrito es obligatorio.',
    [`sedes[${i}].ubigeo`]: !/^\d{6}$/.test(s.ubigeo ?? '') && 'El ubigeo debe tener 6 dígitos.',
  });
}
ruta('POST', '/establecimientos', ['Titular'], ({ u, body }) => {
  const b = body as T.EstablecimientoGuardar;
  const t = titularDeUsuario(u);
  if (!t) throw new HttpError(409, 'Primero registre sus datos de titular (CUS-03).');
  const tipo = db.tipos.find((x) => x.idTipoEst === b.idTipoEst);
  const cat = db.categorias.find((c) => c.idCategoriaEst === tipo?.idCategoriaEst);
  validar({
    nombreEstablecimiento: !b.nombreEstablecimiento?.trim() && 'El nombre comercial es obligatorio.',
    idTipoEst: !tipo && 'Seleccione el tipo de establecimiento.',
    codigoIpress: !/^\d{8}$/.test(b.codigoIpress ?? '') && 'El código RENIPRESS debe tener 8 dígitos.',
    directorMedico: (!b.directorMedico?.nombres || !b.directorMedico?.numeroColegiatura) && 'Indique el director médico y su colegiatura.',
    servicios: !b.servicios?.length && 'Indique al menos un servicio.',
    sedes: !b.sedes?.length && 'Registre al menos una sede.',
  });
  if (cat && b.sedes.length > cat.maxDirecciones) {
    throw new HttpError(400, `La categoría ${cat.nombreCategoria} admite como máximo ${cat.maxDirecciones} sede(s).`);
  }
  b.sedes.forEach(validarSede);
  if (b.codigoIpress.endsWith('0')) throw new HttpError(400, 'El código RENIPRESS no es válido (CUS-24).');
  const e = {
    idEstablecimiento: nextId(db, 'establecimiento'),
    idTipoEst: b.idTipoEst,
    idTitular: t.idTitular,
    codigoIpress: b.codigoIpress,
    nombreEstablecimiento: b.nombreEstablecimiento.trim(),
    directorMedico: b.directorMedico,
    servicios: b.servicios,
    telefono: b.telefono ?? null,
    email: b.email ?? null,
    horarioAtencion: b.horarioAtencion ?? null,
    estado: 'Registrado' as const,
    sedes: b.sedes.map((s) => ({ ...s, idSede: nextId(db, 'sede'), autoridadCompetente: autoridadCompetente(s.departamento, s.provincia) })),
  };
  db.establecimientos.push(e);
  bitacora(u, 'CREAR', 'Establecimiento', e.idEstablecimiento, `${e.sedes.length} sede(s)`);
  return establecimientoDto(e);
});
ruta('POST', '/establecimientos/:id/sedes', ['Titular'], ({ u, params, body }) => {
  const e = getEstablecimiento(Number(params[0]), u);
  const s = body as T.SedeGuardar;
  validarSede(s, 0);
  const tipo = db.tipos.find((x) => x.idTipoEst === e.idTipoEst);
  const cat = db.categorias.find((c) => c.idCategoriaEst === tipo?.idCategoriaEst);
  if (cat && e.sedes.length >= cat.maxDirecciones) {
    throw new HttpError(409, `La categoría ${cat.nombreCategoria} admite como máximo ${cat.maxDirecciones} sede(s).`);
  }
  const sede = { ...s, idSede: nextId(db, 'sede'), autoridadCompetente: autoridadCompetente(s.departamento, s.provincia) };
  e.sedes.push(sede);
  bitacora(u, 'CREAR', 'Sede', sede.idSede);
  return sede;
});
ruta('GET', '/establecimientos/:id/cambios', 'auth', ({ u, params }) => {
  const e = getEstablecimiento(Number(params[0]), u);
  return db.cambios.filter((c) => c.idEstablecimiento === e.idEstablecimiento).map(({ idEstablecimiento: _e, ...c }) => c).reverse();
});
ruta('POST', '/establecimientos/:id/cambios', ['Titular'], ({ u, params, body }) => {
  // CUS-18 / RF-34: se conserva el valor anterior.
  const e = getEstablecimiento(Number(params[0]), u);
  const b = body as T.CambioDatosCrear;
  validar({
    valorNuevo: !b.valorNuevo?.trim() && 'Indique el nuevo valor.',
    sustento: !b.sustento?.trim() && 'Indique el sustento del cambio.',
  });
  let anterior = '';
  switch (b.campo) {
    case 'direccion': {
      const s = e.sedes[0];
      anterior = s.direccion;
      s.direccion = b.valorNuevo.trim();
      break;
    }
    case 'directorMedico':
      anterior = `${e.directorMedico.nombres} (CMP ${e.directorMedico.numeroColegiatura})`;
      e.directorMedico = { ...e.directorMedico, nombres: b.valorNuevo.trim() };
      break;
    case 'servicios':
      anterior = e.servicios.join(', ');
      e.servicios = b.valorNuevo.split(',').map((x) => x.trim()).filter(Boolean);
      break;
    case 'categoria': {
      const tipo = db.tipos.find((t) => t.nombreTipo === b.valorNuevo.trim() || String(t.idTipoEst) === b.valorNuevo.trim());
      if (!tipo) throw new HttpError(400, 'Tipo o categoría no válido.');
      anterior = db.tipos.find((t) => t.idTipoEst === e.idTipoEst)?.nombreTipo ?? '';
      e.idTipoEst = tipo.idTipoEst;
      break;
    }
    case 'titular': {
      const t = db.titulares.find((x) => x.idTitular === e.idTitular);
      anterior = t?.razonSocial ?? '';
      if (t) t.razonSocial = b.valorNuevo.trim();
      break;
    }
    default:
      throw new HttpError(400, 'Campo no válido.');
  }
  const c = {
    idCambio: nextId(db, 'cambio'),
    idEstablecimiento: e.idEstablecimiento,
    campo: b.campo,
    valorAnterior: anterior,
    valorNuevo: b.valorNuevo.trim(),
    sustento: b.sustento.trim(),
    fecha: ahora(),
    usuario: u.nombre,
  };
  db.cambios.push(c);
  bitacora(u, 'MODIFICAR', 'Establecimiento', e.idEstablecimiento, `Cambio de ${b.campo}`);
  const { idEstablecimiento: _e, ...dto } = c;
  return dto;
});
ruta('GET', '/establecimientos/:id/linea-tiempo', 'auth', ({ u, params }) => {
  const e = getEstablecimiento(Number(params[0]), u);
  const ev: T.EventoLineaTiempo[] = [];
  for (const x of db.expedientes.filter((x) => x.idEstablecimiento === e.idEstablecimiento)) {
    for (const h of x.historial) {
      ev.push({ fecha: h.fecha, titulo: `${x.numeroExpediente}: ${ETIQUETA_ESTADO[h.estadoNuevo]}`, detalle: h.motivo, usuario: h.usuario, tipo: 'estado' });
    }
  }
  for (const c of db.cambios.filter((c) => c.idEstablecimiento === e.idEstablecimiento)) {
    ev.push({ fecha: c.fecha, titulo: `Cambio de ${c.campo}`, detalle: `${c.valorAnterior} → ${c.valorNuevo}`, usuario: c.usuario, tipo: 'cambio' });
  }
  for (const a of db.autorizaciones.filter((a) => a.idEstablecimiento === e.idEstablecimiento)) {
    ev.push({ fecha: a.fechaEmision + 'T12:00:00Z', titulo: `Autorización ${a.numeroAutorizacion}`, detalle: `Vence el ${a.fechaVencimiento}`, tipo: 'decision' });
  }
  return ev.sort((a, b) => b.fecha.localeCompare(a.fecha));
});

// ----- Solicitudes (CUS-06, CUS-17) -----
ruta('POST', '/solicitudes', ['Titular'], ({ u, body }) => {
  const { datos, files } = leerForm(body);
  const b = datos as unknown as T.SolicitudCrear;
  const est = getEstablecimiento(Number(b.idEstablecimiento), u);
  const sede = est.sedes.find((s) => s.idSede === Number(b.idSede));
  const ts = db.tiposSolicitud.find((t) => t.idTipoSolicitud === Number(b.idTipoSolicitud));
  validar({ idSede: !sede && 'Seleccione una sede del establecimiento.', idTipoSolicitud: !ts && 'Seleccione el procedimiento.' });
  if (ts!.codigo === 'RENOVACION') {
    // RF-12 / CUS-06 1a
    const ant = db.autorizaciones.find((a) => a.idAutorizacion === Number(b.idAutorizacionAnterior));
    if (!ant || ant.idEstablecimiento !== est.idEstablecimiento) {
      throw new HttpError(400, 'Seleccione la autorización anterior que desea renovar.', { idAutorizacionAnterior: ['Obligatorio para renovación.'] });
    }
    if (ant.sinEfecto) throw new HttpError(409, 'La autorización seleccionada ya no tiene efecto.');
  }
  const enCurso = db.expedientes.find(
    (x) => x.idEstablecimiento === est.idEstablecimiento && x.idSede === sede!.idSede && !['Aprobado', 'Denegado'].includes(x.estado),
  );
  if (enCurso) throw new HttpError(409, `La sede ya tiene el expediente ${enCurso.numeroExpediente} en trámite.`);

  // RF-15: se congela la versión vigente del catálogo.
  const requisitos = db.requisitos
    .filter((r) => r.activo && r.idTipoEst === est.idTipoEst && r.idTipoSolicitud === ts!.idTipoSolicitud)
    .map(({ activo: _a, ...r }) => r);
  const metas = b.documentos ?? [];
  if (metas.length !== files.length) throw new HttpError(400, 'Cada documento debe tener su archivo adjunto.');
  // RF-08 / CUS-06 4a
  const faltan = requisitos.filter((r) => r.obligatorio && !metas.some((m) => m.idRequisito === r.idRequisito));
  if (faltan.length) {
    throw new HttpError(400, `Falta adjuntar: ${faltan.map((f) => f.nombreRequisito).join('; ')}.`, {
      documentos: faltan.map((f) => `Falta: ${f.nombreRequisito}`),
    });
  }
  const anio = new Date().getFullYear();
  const id = nextId(db, 'solicitud');
  const x: ExpedienteDb = {
    idSolicitud: id,
    numeroExpediente: `EXP-${anio}-${String(id).padStart(6, '0')}`,
    idEstablecimiento: est.idEstablecimiento,
    idSede: sede!.idSede,
    idTipoSolicitud: ts!.idTipoSolicitud,
    idAutorizacionAnterior: ts!.codigo === 'RENOVACION' ? Number(b.idAutorizacionAnterior) : null,
    idUsuarioSolicitante: u.id,
    fechaPresentacion: ahora(),
    fechaVencimientoPlazo: fechaDias(ts!.plazoLegal),
    estado: 'Registrado',
    idEvaluador: null,
    versionCatalogo: db.versionCatalogo,
    requisitos,
    observaciones: [],
    informeTecnico: null,
    decision: null,
    historial: [{ estadoAnterior: null, estadoNuevo: 'Registrado', fecha: ahora(), usuario: u.nombre, motivo: 'Solicitud presentada por el titular' }],
  };
  metas.forEach((m, i) => {
    const req = requisitos.find((r) => r.idRequisito === m.idRequisito);
    if (!req) throw new HttpError(400, 'Un documento no corresponde a los requisitos del procedimiento.');
    if (req.tieneVigencia && !m.fechaVencimiento) throw new HttpError(400, `Indique la fecha de vencimiento de: ${req.nombreRequisito}.`);
    guardarArchivo(
      files[i],
      { ...m, idSolicitud: id, origen: 'Solicitud', idRequisito: req.idRequisito, nombreRequisito: req.nombreRequisito, conforme: null },
      req.formatos,
    );
  });
  db.expedientes.push(x);
  bitacora(u, 'CREAR', 'Solicitud', x.numeroExpediente, `${ts!.nombre}; ${files.length} documento(s)`);
  notificar(u, correoTitularDe(x), `Solicitud registrada: ${x.numeroExpediente}`, x.numeroExpediente);
  return { idSolicitud: id, numeroExpediente: x.numeroExpediente, estado: x.estado } satisfies T.SolicitudCreada;
});
ruta('GET', '/solicitudes/mias', ['Titular'], ({ u }) =>
  db.expedientes.filter((x) => expedienteVisible(x, u)).map(resumen).reverse(),
);

// ----- Expedientes (CUS-07 a CUS-16, CUS-19, CUS-20) -----
ruta('GET', '/expedientes/bandeja', ['MesaPartes', 'Evaluador', 'Autoridad', 'Administrador'], ({ u, query }) => {
  const estado = query.get('estado');
  const q = (query.get('q') ?? '').toLowerCase();
  const soloVencidos = query.get('soloVencidos') === 'true';
  const visible = (x: ExpedienteDb) =>
    u.roles.includes('Administrador') ||
    (u.roles.includes('MesaPartes') && ['Registrado', 'EnRevisionAdmisibilidad', 'Admitido', 'Observado'].includes(x.estado) &&
      (x.estado !== 'Observado' || x.observaciones.some((o) => o.origen === 'Admisibilidad' && o.estado !== 'Levantada'))) ||
    (u.roles.includes('Evaluador') && x.idEvaluador === u.id) ||
    (u.roles.includes('Autoridad') && ['EnDecision', 'Aprobado', 'Denegado'].includes(x.estado));
  return db.expedientes
    .filter(visible)
    .map(resumen)
    .filter(
      (r) =>
        (!estado || r.estado === estado) &&
        (!q || r.numeroExpediente.toLowerCase().includes(q) || r.establecimiento.toLowerCase().includes(q)) &&
        (!soloVencidos || (r.diasRestantes ?? 1) <= 5),
    )
    .sort((a, b) => (a.diasRestantes ?? 9999) - (b.diasRestantes ?? 9999));
});
ruta('GET', '/expedientes/:id', 'auth', ({ u, params }) => detalle(getExpediente(Number(params[0]), u)));
ruta('GET', '/expedientes/:id/linea-tiempo', 'auth', ({ u, params }) => {
  const x = getExpediente(Number(params[0]), u);
  const ev: T.EventoLineaTiempo[] = x.historial.map((h) => ({
    fecha: h.fecha,
    titulo: `Estado: ${ETIQUETA_ESTADO[h.estadoNuevo]}`,
    detalle: h.motivo,
    usuario: h.usuario,
    tipo: h.estadoNuevo === 'Aprobado' || h.estadoNuevo === 'Denegado' ? 'decision' : 'estado',
  }));
  for (const d of db.documentos.filter((d) => d.idSolicitud === x.idSolicitud)) {
    ev.push({ fecha: d.fechaCarga, titulo: `Documento cargado: ${d.nombreArchivo}`, detalle: d.version > 1 ? `Versión ${d.version}` : d.nombreRequisito, tipo: 'documento' });
  }
  for (const o of x.observaciones) {
    ev.push({ fecha: o.fechaRegistro, titulo: `Observación ${o.idObservacion} (${o.origen})`, detalle: o.descripcion, tipo: 'observacion' });
    if (o.subsanacion) ev.push({ fecha: o.subsanacion.fecha, titulo: `Subsanación de ${o.idObservacion}`, detalle: o.subsanacion.comentario, tipo: 'observacion' });
    if (o.verificacion) ev.push({ fecha: o.verificacion.fecha, titulo: `${o.idObservacion}: ${o.verificacion.resultado === 'Levantada' ? 'levantada' : 'no levantada'}`, detalle: o.verificacion.comentario, usuario: o.verificacion.usuario, tipo: 'observacion' });
  }
  for (const i of db.inspecciones.filter((i) => i.idSolicitud === x.idSolicitud)) {
    ev.push({ fecha: i.fechaProgramada, titulo: `Inspección ${i.tipoInspeccion.toLowerCase()} (${i.estado})`, detalle: i.motivo ?? i.conclusion ?? null, tipo: 'inspeccion' });
  }
  return ev.sort((a, b) => b.fecha.localeCompare(a.fecha));
});
ruta('POST', '/expedientes/:id/recibir', ['MesaPartes'], ({ u, params }) => {
  const x = getExpediente(Number(params[0]), u);
  exigirEstado(x, 'Registrado');
  cambiarEstado(x, 'EnRevisionAdmisibilidad', u, 'Recibido por mesa de partes');
  return detalle(x);
});
ruta('POST', '/expedientes/:id/admisibilidad', ['MesaPartes'], ({ u, params, body }) => {
  // CUS-07 / RF-09
  const x = getExpediente(Number(params[0]), u);
  const b = body as T.AdmisibilidadRequest;
  exigirEstado(x, 'EnRevisionAdmisibilidad');
  if (b.resultado === 'Observado') {
    validar({ observaciones: !b.observaciones?.length && 'Indique qué requisitos están incompletos.' });
    crearObservaciones(x, 'Admisibilidad', b.observaciones);
    cambiarEstado(x, 'Observado', u, b.motivo || 'Requisitos incompletos');
    notificar(u, correoTitularDe(x), `Expediente ${x.numeroExpediente} observado en admisibilidad`, x.numeroExpediente);
  } else {
    for (const o of x.observaciones.filter((o) => o.origen === 'Admisibilidad' && o.estado !== 'Levantada')) {
      o.estado = 'Levantada';
      o.verificacion = { resultado: 'Levantada', comentario: 'Admitido por mesa de partes', fecha: ahora(), usuario: u.nombre };
    }
    cambiarEstado(x, 'Admitido', u, b.motivo || 'Requisitos completos');
    notificar(u, correoTitularDe(x), `Expediente ${x.numeroExpediente} admitido`, x.numeroExpediente);
  }
  return detalle(x);
});
ruta('POST', '/expedientes/:id/asignar', ['MesaPartes'], ({ u, params, body }) => {
  // CUS-08 / RF-11
  const x = getExpediente(Number(params[0]), u);
  exigirEstado(x, 'Admitido');
  const ev = db.usuarios.find((y) => y.id === Number((body as { idEvaluador: number }).idEvaluador) && y.roles.includes('Evaluador') && y.activo);
  if (!ev) throw new HttpError(400, 'Seleccione un evaluador válido.');
  x.idEvaluador = ev.id;
  cambiarEstado(x, 'EnEvaluacion', u, `Asignado a ${ev.nombre}`);
  return detalle(x);
});
function exigirEvaluadorAsignado(x: ExpedienteDb, u: UsuarioDb) {
  if (x.idEvaluador !== u.id) throw new HttpError(403, 'El expediente está asignado a otro evaluador.');
}
ruta('POST', '/expedientes/:id/evaluacion-documental', ['Evaluador'], ({ u, params, body }) => {
  // CUS-09 (+ CUS-12 si hay observaciones)
  const x = getExpediente(Number(params[0]), u);
  exigirEvaluadorAsignado(x, u);
  exigirEstado(x, 'EnEvaluacion');
  const b = body as T.EvaluacionDocumentalRequest;
  for (const d of b.documentos ?? []) {
    const doc = db.documentos.find((y) => y.idDocumento === d.idDocumento && y.idSolicitud === x.idSolicitud);
    if (doc) doc.conforme = d.conforme;
  }
  const noConformes = (b.documentos ?? []).filter((d) => !d.conforme);
  if (noConformes.length && !b.observaciones?.length) {
    throw new HttpError(400, 'Registre al menos una observación para los documentos no conformes.');
  }
  bitacora(u, 'EVALUAR_DOCUMENTOS', 'Solicitud', x.numeroExpediente, `${noConformes.length} no conforme(s)`);
  if (b.observaciones?.length) {
    crearObservaciones(x, 'Documental', b.observaciones);
    cambiarEstado(x, 'Observado', u, `${b.observaciones.length} observación(es) documental(es)`);
    notificar(u, correoTitularDe(x), `Observaciones en el expediente ${x.numeroExpediente}`, x.numeroExpediente);
  }
  return detalle(x);
});
ruta('POST', '/expedientes/:id/inspecciones', ['Evaluador'], ({ u, params, body }) => {
  // CUS-10 / RF-20
  const x = getExpediente(Number(params[0]), u);
  exigirEvaluadorAsignado(x, u);
  exigirEstado(x, 'EnEvaluacion', 'Subsanado', 'Inspeccionado');
  if (abiertas(x).length) throw new HttpError(409, 'Hay observaciones pendientes; no se puede programar la inspección.');
  if (db.inspecciones.some((i) => i.idSolicitud === x.idSolicitud && ['Programada', 'Reprogramada'].includes(i.estado))) {
    throw new HttpError(409, 'Ya existe una inspección programada para este expediente.');
  }
  const b = body as T.ProgramarInspeccionRequest;
  const inspectores = (b.idInspectores ?? []).map((id) => db.usuarios.find((y) => y.id === id && y.roles.includes('Inspector')));
  validar({
    fechaProgramada: (!b.fechaProgramada || Date.parse(b.fechaProgramada) < Date.now()) && 'La fecha debe ser futura.',
    idInspectores: (!inspectores.length || inspectores.some((i) => !i)) && 'Seleccione al menos un inspector.',
  });
  const i: InspeccionDb = {
    idInspeccion: nextId(db, 'inspeccion'),
    idSolicitud: x.idSolicitud,
    tipoInspeccion: b.tipoInspeccion ?? (db.inspecciones.some((y) => y.idSolicitud === x.idSolicitud && y.estado === 'Realizada') ? 'Verificacion' : 'Inicial'),
    fechaProgramada: new Date(b.fechaProgramada).toISOString(),
    inspectores: inspectores.map((y) => ({ id: y!.id, nombre: y!.nombre })),
    estado: 'Programada',
    motivo: null,
    conclusion: null,
    listaVerificacion: listaVerificacion(x),
  };
  db.inspecciones.push(i);
  cambiarEstado(x, 'InspeccionProgramada', u, `Inspección para el ${new Date(i.fechaProgramada).toLocaleString('es-PE')}`);
  notificar(u, correoTitularDe(x), `Inspección programada – ${x.numeroExpediente}`, x.numeroExpediente);
  return inspeccionDto(i);
});
ruta('POST', '/expedientes/:id/informe-tecnico', ['Evaluador'], ({ u, params, body }) => {
  // CUS-15 / RF-28
  const x = getExpediente(Number(params[0]), u);
  exigirEvaluadorAsignado(x, u);
  exigirEstado(x, 'Inspeccionado', 'Subsanado');
  if (abiertas(x).length) throw new HttpError(409, 'Hay observaciones sin levantar.');
  if (!db.inspecciones.some((i) => i.idSolicitud === x.idSolicitud && i.estado === 'Realizada')) {
    throw new HttpError(409, 'El informe técnico requiere una inspección realizada.');
  }
  const b = body as T.InformeTecnicoRequest;
  validar({ resumen: (b.resumen ?? '').trim().length < 20 && 'El resumen debe tener al menos 20 caracteres.' });
  x.informeTecnico = { conclusion: b.conclusion, resumen: b.resumen.trim(), recomendaciones: b.recomendaciones ?? null, fecha: ahora(), evaluador: u.nombre };
  cambiarEstado(x, 'EnDecision', u, `Informe técnico ${b.conclusion.toLowerCase()}`);
  return detalle(x);
});
ruta('POST', '/expedientes/:id/decision', ['Autoridad'], ({ u, params, body }) => {
  // CUS-16 / RF-29 a RF-32
  const x = getExpediente(Number(params[0]), u);
  exigirEstado(x, 'EnDecision');
  const { datos, files } = leerForm(body);
  const b = datos as unknown as T.DecisionRequest;
  validar({
    fundamento: !b.fundamento?.trim() && 'El fundamento es obligatorio.',
    numeroResolucion: !b.numeroResolucion?.trim() && 'El número de resolución es obligatorio.',
    resolucion: !files.length && 'Adjunte la resolución firmada.',
  });
  if (b.resultado === 'Aprobado') {
    // RF-30
    if (abiertas(x).length) throw new HttpError(409, 'No se puede aprobar: hay observaciones pendientes (RF-30).');
    const faltantes = x.requisitos.filter(
      (r) => r.obligatorio && !db.documentos.some((d) => d.idSolicitud === x.idSolicitud && d.idRequisito === r.idRequisito && d.vigente && d.conforme !== false),
    );
    if (faltantes.length) throw new HttpError(409, `No se puede aprobar: requisitos obligatorios sin cumplir (${faltantes.map((f) => f.nombreRequisito).join('; ')}).`);
    validar({ serviciosAutorizados: !b.serviciosAutorizados?.length && 'Indique los servicios autorizados.' });
  }
  const resol = guardarArchivo(files[0], { idSolicitud: x.idSolicitud, origen: 'Resolucion', tipoDocumento: 'Resolución', emisor: u.nombre, fechaEmision: fechaDias(0), idRequisito: null, nombreRequisito: null, conforme: null }, ['pdf']);
  x.decision = { resultado: b.resultado, fundamento: b.fundamento.trim(), numeroResolucion: b.numeroResolucion.trim(), fecha: ahora(), autoridad: u.nombre, idResolucion: resol.idDocumento };
  const est = requerir(db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento));
  if (b.resultado === 'Aprobado') {
    const tipo = db.tipos.find((t) => t.idTipoEst === est.idTipoEst);
    const anios = tipo?.plazoVigenciaAnios ?? 3;
    if (x.idAutorizacionAnterior) {
      const ant = db.autorizaciones.find((a) => a.idAutorizacion === x.idAutorizacionAnterior);
      if (ant) ant.sinEfecto = true;
    }
    const id = nextId(db, 'autorizacion');
    db.autorizaciones.push({
      idAutorizacion: id,
      numeroAutorizacion: `AS-${new Date().getFullYear()}-${String(id).padStart(6, '0')}`,
      idEstablecimiento: est.idEstablecimiento,
      idSede: x.idSede,
      numeroResolucion: x.decision.numeroResolucion,
      fechaEmision: fechaDias(0),
      fechaVencimiento: fechaDias(Math.round(anios * 365.25)),
      serviciosAutorizados: b.serviciosAutorizados,
      sinEfecto: false,
    });
    est.estado = 'Autorizado';
  } else if (!db.autorizaciones.some((a) => a.idEstablecimiento === est.idEstablecimiento && !a.sinEfecto)) {
    est.estado = 'NoAutorizado';
  }
  cambiarEstado(x, b.resultado, u, `Resolución ${x.decision.numeroResolucion}`);
  notificar(u, correoTitularDe(x), `Decisión sobre el expediente ${x.numeroExpediente}: ${b.resultado}`, x.numeroExpediente);
  return detalle(x);
});

// ----- Documentos (RF-17 a RF-19) -----
ruta('GET', '/documentos/alertas', 'auth', ({ u, query }) => {
  const dias = Number(query.get('dias') ?? 30);
  const lim = Date.now() + dias * DIA;
  return db.documentos
    .filter((d) => d.vigente && d.fechaVencimiento && Date.parse(d.fechaVencimiento) <= lim && d.idSolicitud)
    .map((d) => ({ d, x: db.expedientes.find((x) => x.idSolicitud === d.idSolicitud)! }))
    .filter(({ x }) => x && expedienteVisible(x, u))
    .map(({ d, x }) => ({
      idDocumento: d.idDocumento,
      nombreArchivo: d.nombreArchivo,
      nombreRequisito: d.nombreRequisito,
      numeroExpediente: x.numeroExpediente,
      establecimiento: db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento)?.nombreEstablecimiento ?? '',
      fechaVencimiento: d.fechaVencimiento!,
      diasParaVencer: Math.ceil((Date.parse(d.fechaVencimiento! + 'T23:59:59') - Date.now()) / DIA),
    }) satisfies T.AlertaDocumento);
});
function getDocumento(id: number, u: UsuarioDb) {
  const d = requerir(db.documentos.find((x) => x.idDocumento === id), 'No se encontró el documento.');
  const x = d.idSolicitud ? db.expedientes.find((e) => e.idSolicitud === d.idSolicitud) : null;
  if (x && !expedienteVisible(x, u)) throw new HttpError(403, 'No tiene permiso para ver este documento.');
  return d;
}
ruta('GET', '/documentos/:id/descarga', 'auth', ({ u, params }) => {
  const d = getDocumento(Number(params[0]), u);
  bitacora(u, 'DESCARGAR', 'Documento', d.idDocumento, d.nombreArchivo); // RNF-06
  const blob = archivos.get(d.idDocumento) ?? new Blob([`Documento simulado: ${d.nombreArchivo}`], { type: 'text/plain' });
  const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : `mock://documentos/${d.idDocumento}`;
  return { url, expiraEn: isoDias(5 / 1440) };
});
ruta('GET', '/documentos/:id/versiones', 'auth', ({ u, params }) => {
  const d = getDocumento(Number(params[0]), u);
  if (!d.idRequisito) return [aDocumento(d)];
  return db.documentos
    .filter((x) => x.idSolicitud === d.idSolicitud && x.idRequisito === d.idRequisito)
    .sort((a, b) => b.version - a.version)
    .map(aDocumento);
});

// ----- Inspecciones (CUS-10, CUS-11) -----
ruta('GET', '/inspecciones/mias', ['Inspector'], ({ u }) =>
  db.inspecciones
    .filter((i) => i.inspectores.some((p) => p.id === u.id))
    .map(inspeccionDto)
    .sort((a, b) => a.fechaProgramada.localeCompare(b.fechaProgramada)),
);
function getInspeccion(id: number, u: UsuarioDb) {
  const i = requerir(db.inspecciones.find((x) => x.idInspeccion === id), 'No se encontró la inspección.');
  if (u.roles.includes('Inspector') && !u.roles.includes('Evaluador') && !i.inspectores.some((p) => p.id === u.id)) {
    throw new HttpError(403, 'La inspección está asignada a otro inspector.');
  }
  return i;
}
ruta('GET', '/inspecciones/:id', TODOS_INTERNOS, ({ u, params }) => inspeccionDto(getInspeccion(Number(params[0]), u)));
ruta('POST', '/inspecciones/:id/reprogramar', ['Evaluador'], ({ u, params, body }) => {
  // RF-21
  const i = getInspeccion(Number(params[0]), u);
  const b = body as T.ReprogramarRequest;
  if (!['Programada', 'Reprogramada', 'NoRealizada'].includes(i.estado)) throw new HttpError(409, 'La inspección ya no se puede reprogramar.');
  validar({
    motivo: !b.motivo?.trim() && 'Indique el motivo.',
    fechaProgramada: (!b.fechaProgramada || Date.parse(b.fechaProgramada) < Date.now()) && 'La fecha debe ser futura.',
  });
  i.fechaProgramada = new Date(b.fechaProgramada).toISOString();
  i.estado = 'Reprogramada';
  i.motivo = b.motivo.trim();
  const x = requerir(db.expedientes.find((e) => e.idSolicitud === i.idSolicitud));
  bitacora(u, 'REPROGRAMAR', 'Inspeccion', i.idInspeccion, b.motivo);
  notificar(u, correoTitularDe(x), `Inspección reprogramada – ${x.numeroExpediente}`, x.numeroExpediente);
  return inspeccionDto(i);
});
ruta('POST', '/inspecciones/:id/cancelar', ['Evaluador'], ({ u, params, body }) => {
  const i = getInspeccion(Number(params[0]), u);
  const motivo = String((body as { motivo: string }).motivo ?? '').trim();
  validar({ motivo: !motivo && 'Indique el motivo.' });
  if (!['Programada', 'Reprogramada', 'NoRealizada'].includes(i.estado)) throw new HttpError(409, 'La inspección ya no se puede cancelar.');
  i.estado = 'Cancelada';
  i.motivo = motivo;
  const x = requerir(db.expedientes.find((e) => e.idSolicitud === i.idSolicitud));
  if (x.estado === 'InspeccionProgramada') cambiarEstado(x, 'EnEvaluacion', u, `Inspección cancelada: ${motivo}`);
  bitacora(u, 'CANCELAR', 'Inspeccion', i.idInspeccion, motivo);
  return inspeccionDto(i);
});
ruta('POST', '/inspecciones/:id/resultado', ['Inspector'], ({ u, params, body }) => {
  // CUS-11 / RF-22 a RF-24
  const i = getInspeccion(Number(params[0]), u);
  if (!['Programada', 'Reprogramada'].includes(i.estado)) throw new HttpError(409, 'La inspección no está pendiente.');
  const { datos, files } = leerForm(body);
  const b = datos as unknown as T.ResultadoInspeccionRequest;
  const sinResponder = i.listaVerificacion.filter((it) => !b.respuestas?.some((r) => r.idItem === it.idItem && r.respuesta));
  validar({
    respuestas: sinResponder.length > 0 && `Faltan responder ${sinResponder.length} ítem(s) de la lista.`,
    conclusion: !b.conclusion && 'Indique la conclusión.',
    archivos: !files.length && 'Adjunte el acta de inspección.',
  });
  if (b.conclusion !== 'Conforme' && !b.hallazgos?.length) {
    throw new HttpError(400, 'Registre los hallazgos que sustentan la conclusión.');
  }
  for (const it of i.listaVerificacion) {
    const r = b.respuestas.find((y) => y.idItem === it.idItem)!;
    it.respuesta = r.respuesta;
    it.comentario = r.comentario ?? null;
  }
  for (const f of files) {
    const esImagen = /\.(jpe?g|png)$/i.test(f.name);
    guardarArchivo(f, { idSolicitud: i.idSolicitud, origen: 'Inspeccion', idInspeccion: i.idInspeccion, tipoDocumento: esImagen ? 'Fotografía' : 'Acta', emisor: u.nombre, fechaEmision: fechaDias(0), idRequisito: null, nombreRequisito: null, conforme: null }, ['pdf', 'jpg', 'jpeg', 'png']);
  }
  i.estado = 'Realizada';
  i.conclusion = b.conclusion;
  const x = requerir(db.expedientes.find((e) => e.idSolicitud === i.idSolicitud));
  cambiarEstado(x, 'Inspeccionado', u, `Inspección realizada: ${b.conclusion}`);
  if (b.hallazgos?.length) {
    // CUS-11 6a → CUS-12
    crearObservaciones(x, 'Inspeccion', b.hallazgos);
    cambiarEstado(x, 'Observado', u, `${b.hallazgos.length} hallazgo(s) de inspección`);
    notificar(u, correoTitularDe(x), `Hallazgos de inspección – ${x.numeroExpediente}`, x.numeroExpediente);
  }
  return inspeccionDto(i);
});
ruta('POST', '/inspecciones/:id/no-realizada', ['Inspector'], ({ u, params, body }) => {
  // CUS-11 3a
  const i = getInspeccion(Number(params[0]), u);
  const motivo = String((body as { motivo: string }).motivo ?? '').trim();
  validar({ motivo: !motivo && 'Indique por qué no se pudo realizar.' });
  if (!['Programada', 'Reprogramada'].includes(i.estado)) throw new HttpError(409, 'La inspección no está pendiente.');
  i.estado = 'NoRealizada';
  i.motivo = motivo;
  bitacora(u, 'NO_REALIZADA', 'Inspeccion', i.idInspeccion, motivo);
  return inspeccionDto(i);
});

// ----- Observaciones (CUS-13, CUS-14) -----
function getObservacion(id: string, u: UsuarioDb) {
  for (const x of db.expedientes) {
    const o = x.observaciones.find((y) => y.idObservacion === id);
    if (o) {
      if (!expedienteVisible(x, u)) throw new HttpError(403, 'No tiene acceso a esta observación.');
      return { x, o };
    }
  }
  throw new HttpError(404, 'No se encontró la observación.');
}
ruta('POST', '/observaciones/:id/subsanacion', ['Titular'], ({ u, params, body }) => {
  const { x, o } = getObservacion(params[0], u);
  if (x.estado !== 'Observado') throw new HttpError(409, 'El expediente no está observado.');
  if (!['Pendiente', 'NoLevantada'].includes(o.estado)) throw new HttpError(409, 'La observación ya fue subsanada.');
  const { datos, files } = leerForm(body);
  const comentario = String(datos.comentario ?? '').trim();
  validar({ comentario: !comentario && 'Describa cómo subsanó la observación.', archivos: !files.length && 'Adjunte al menos una evidencia.' });
  const reemplaza = datos.reemplazaIdRequisito ? Number(datos.reemplazaIdRequisito) : null;
  const ids: number[] = [];
  files.forEach((f, idx) => {
    if (idx === 0 && reemplaza) {
      // RF-17: nueva versión, la anterior se conserva pero deja de ser la vigente.
      const req = x.requisitos.find((r) => r.idRequisito === reemplaza);
      if (!req) throw new HttpError(400, 'El requisito a reemplazar no pertenece al expediente.');
      const previas = db.documentos.filter((d) => d.idSolicitud === x.idSolicitud && d.idRequisito === reemplaza);
      const ultima = previas.find((d) => d.vigente);
      previas.forEach((d) => (d.vigente = false));
      const nuevo = guardarArchivo(
        f,
        { idSolicitud: x.idSolicitud, origen: 'Subsanacion', idObservacion: o.idObservacion, idRequisito: reemplaza, nombreRequisito: req.nombreRequisito, tipoDocumento: ultima?.tipoDocumento ?? 'Otro', emisor: ultima?.emisor ?? null, fechaEmision: fechaDias(0), fechaVencimiento: ultima?.fechaVencimiento ?? null, conforme: null, version: Math.max(0, ...previas.map((p) => p.version)) + 1 },
        req.formatos,
      );
      ids.push(nuevo.idDocumento);
    } else {
      const ev = guardarArchivo(f, { idSolicitud: x.idSolicitud, origen: 'Subsanacion', idObservacion: o.idObservacion, idRequisito: null, nombreRequisito: null, tipoDocumento: 'Evidencia', emisor: u.nombre, fechaEmision: fechaDias(0), conforme: null }, ['pdf', 'jpg', 'jpeg', 'png']);
      ev.vigente = false; // las evidencias se listan en la observación, no en los documentos del expediente
      ids.push(ev.idDocumento);
    }
  });
  o.estado = 'Subsanada';
  o.subsanacion = { comentario, fecha: ahora(), idsEvidencias: ids };
  bitacora(u, 'SUBSANAR', 'Observacion', o.idObservacion, `${files.length} evidencia(s)`);
  const quedan = x.observaciones.some((y) => y.estado === 'Pendiente' || y.estado === 'NoLevantada');
  if (!quedan) {
    const soloAdmisibilidad = x.observaciones.filter((y) => y.estado === 'Subsanada').every((y) => y.origen === 'Admisibilidad');
    if (soloAdmisibilidad) cambiarEstado(x, 'EnRevisionAdmisibilidad', u, 'Requisitos completados por el titular');
    else cambiarEstado(x, 'Subsanado', u, 'El titular presentó la subsanación');
  }
  return observacionDto(o);
});
ruta('POST', '/observaciones/:id/verificacion', ['Evaluador', 'Inspector'], ({ u, params, body }) => {
  const { x, o } = getObservacion(params[0], u);
  if (o.estado !== 'Subsanada') throw new HttpError(409, 'La observación no tiene una subsanación por verificar.');
  if (u.roles.includes('Evaluador') && !u.roles.includes('Inspector')) exigirEvaluadorAsignado(x, u);
  const b = body as T.VerificacionRequest;
  validar({ comentario: !b.comentario?.trim() && 'Indique el sustento de la verificación.' });
  o.estado = b.resultado;
  o.verificacion = { resultado: b.resultado, comentario: b.comentario.trim(), fecha: ahora(), usuario: u.nombre };
  bitacora(u, 'VERIFICAR_SUBSANACION', 'Observacion', o.idObservacion, b.resultado);
  if (b.resultado === 'NoLevantada' && x.estado !== 'Observado') {
    cambiarEstado(x, 'Observado', u, `Observación ${o.idObservacion} no levantada`);
    notificar(u, correoTitularDe(x), `Observación no levantada – ${x.numeroExpediente}`, x.numeroExpediente);
  }
  return observacionDto(o);
});

// ----- Autorizaciones (RF-32, RF-33) -----
ruta('GET', '/autorizaciones/mias', ['Titular'], ({ u }) => {
  const t = titularDeUsuario(u);
  const ids = db.establecimientos.filter((e) => e.idTitular === t?.idTitular).map((e) => e.idEstablecimiento);
  return db.autorizaciones.filter((a) => ids.includes(a.idEstablecimiento)).map(autorizacionDto).reverse();
});
ruta('GET', '/autorizaciones', TODOS_INTERNOS, ({ query }) => {
  const estado = query.get('estado');
  return db.autorizaciones.map(autorizacionDto).filter((a) => !estado || a.estado === estado);
});
ruta('GET', '/autorizaciones/alertas', 'auth', ({ u, query }) => {
  const dias = Number(query.get('dias') ?? 90);
  // Un titular solo ve lo suyo; si aún no registró sus datos de titular, no ve nada (igual que Acceso.FiltroTitularAsync del backend).
  const soloTitular = !u.roles.some((r) => r !== 'Titular');
  const t = titularDeUsuario(u);
  const propios = soloTitular ? db.establecimientos.filter((e) => e.idTitular === t?.idTitular).map((e) => e.idEstablecimiento) : null;
  return db.autorizaciones
    .filter((a) => !propios || propios.includes(a.idEstablecimiento))
    .map(autorizacionDto)
    .filter((a) => a.estado !== 'SinEfecto' && a.diasParaVencer <= dias)
    .sort((a, b) => a.diasParaVencer - b.diasParaVencer);
});

// ----- Consulta pública (CUS-21, RNF-10) -----
ruta('GET', '/publico/establecimientos', null, ({ query }) => {
  const q = (k: string) => (query.get(k) ?? '').trim().toLowerCase();
  if (!q('nombre') && !q('ruc') && !q('distrito') && !q('numeroAutorizacion')) {
    throw new HttpError(400, 'Ingrese al menos un criterio de búsqueda.');
  }
  const filas: T.EstablecimientoPublico[] = [];
  for (const e of db.establecimientos) {
    const dto = establecimientoDto(e);
    for (const s of e.sedes) {
      const auts = db.autorizaciones.filter((a) => a.idEstablecimiento === e.idEstablecimiento && a.idSede === s.idSede);
      const a = auts.find((x) => !x.sinEfecto) ?? auts[auts.length - 1];
      const ea = a ? autorizacionDto(a) : null;
      filas.push({
        nombreEstablecimiento: e.nombreEstablecimiento,
        direccion: s.direccion,
        distrito: s.distrito,
        provincia: s.provincia,
        departamento: s.departamento,
        categoria: dto.nombreCategoria,
        tipo: dto.nombreTipo,
        numeroAutorizacion: ea?.numeroAutorizacion ?? null,
        estadoAutorizacion: ea?.estado ?? 'SinAutorizacion',
        fechaVencimiento: ea?.fechaVencimiento ?? null,
        serviciosAutorizados: ea && ea.estado !== 'SinEfecto' && ea.estado !== 'Vencida' ? ea.serviciosAutorizados : [],
      });
      // El RUC solo sirve como filtro; nunca se devuelve (RNF-10).
      const fila = filas[filas.length - 1];
      const coincide =
        (!q('nombre') || fila.nombreEstablecimiento.toLowerCase().includes(q('nombre'))) &&
        (!q('ruc') || dto.rucTitular === q('ruc')) &&
        (!q('distrito') || fila.distrito.toLowerCase().includes(q('distrito'))) &&
        (!q('numeroAutorizacion') || (fila.numeroAutorizacion ?? '').toLowerCase() === q('numeroAutorizacion'));
      if (!coincide) filas.pop();
    }
  }
  return filas;
});

// ----- Bitácora (CUS-22) -----
ruta('GET', '/bitacora', ['Administrador'], ({ query }) => {
  const usuario = (query.get('usuario') ?? '').toLowerCase();
  const accion = (query.get('accion') ?? '').toUpperCase();
  const desde = query.get('desde');
  const hasta = query.get('hasta');
  const pagina = Math.max(1, Number(query.get('pagina') ?? 1));
  const tam = Math.min(100, Math.max(1, Number(query.get('tamanoPagina') ?? 20)));
  const items = db.bitacora
    .filter(
      (b) =>
        (!usuario || b.usuario.toLowerCase().includes(usuario)) &&
        (!accion || b.accion.includes(accion)) &&
        (!desde || b.fecha.slice(0, 10) >= desde) &&
        (!hasta || b.fecha.slice(0, 10) <= hasta),
    )
    .slice()
    .reverse();
  return { items: items.slice((pagina - 1) * tam, pagina * tam), total: items.length, pagina, tamanoPagina: tam } satisfies T.Pagina<T.RegistroBitacora>;
});

// ----- Reportes (CUS-23, RF-42) -----
function enRango(x: ExpedienteDb, q: URLSearchParams) {
  const f = x.fechaPresentacion.slice(0, 10);
  return (!q.get('desde') || f >= q.get('desde')!) && (!q.get('hasta') || f <= q.get('hasta')!);
}
ruta('GET', '/reportes/expedientes-por-estado', ['Autoridad', 'Administrador'], ({ query }) => {
  const m = new Map<string, number>();
  for (const x of db.expedientes.filter((x) => enRango(x, query))) m.set(x.estado, (m.get(x.estado) ?? 0) + 1);
  return [...m].map(([clave, cantidad]) => ({ clave, cantidad }));
});
ruta('GET', '/reportes/expedientes-por-jurisdiccion', ['Autoridad', 'Administrador'], ({ query }) => {
  const m = new Map<string, number>();
  for (const x of db.expedientes.filter((x) => enRango(x, query))) {
    const s = db.establecimientos.find((e) => e.idEstablecimiento === x.idEstablecimiento)?.sedes.find((y) => y.idSede === x.idSede);
    const k = s?.autoridadCompetente ?? 'Sin jurisdicción';
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m].map(([clave, cantidad]) => ({ clave, cantidad })).sort((a, b) => b.cantidad - a.cantidad);
});
ruta('GET', '/reportes/tiempos-atencion', ['Autoridad', 'Administrador'], ({ query }) =>
  db.tiposSolicitud.map((ts) => {
    const res = db.expedientes.filter((x) => enRango(x, query) && x.idTipoSolicitud === ts.idTipoSolicitud && x.decision);
    const dias = res.map((x) => Math.max(0, diasEntre(x.fechaPresentacion, x.decision!.fecha)));
    return {
      tipoSolicitud: ts.nombre,
      expedientesResueltos: res.length,
      promedioDias: dias.length ? Math.round((dias.reduce((a, b) => a + b, 0) / dias.length) * 10) / 10 : 0,
      maximoDias: dias.length ? Math.max(...dias) : 0,
      dentroDelPlazo: dias.filter((d) => d <= ts.plazoLegal).length,
    } satisfies T.TiempoAtencion;
  }),
);

// ---------- punto de entrada ----------
export interface OpcionesMock {
  latenciaMs?: number;
  persistir?: boolean;
}

export function crearMockFetch(opts: OpcionesMock = {}): MockFetch {
  const { latenciaMs = 0, persistir = true } = opts;
  return async (method, path, query, body, token) => {
    if (latenciaMs) await new Promise((r) => setTimeout(r, latenciaMs));
    const r = rutas.find((x) => x.method === method && x.patron.test(path));
    if (!r) return { status: 404, data: { title: 'Ruta no encontrada', status: 404 } };
    const params = path.match(r.patron)!.slice(1).map(decodeURIComponent);
    try {
      let u: UsuarioDb | null = null;
      if (r.roles !== null) {
        u = usuarioDe(token);
        if (!u) throw new HttpError(401, 'Su sesión expiró. Inicie sesión nuevamente.');
        if (Array.isArray(r.roles) && !u.roles.some((x) => (r.roles as T.Rol[]).includes(x))) {
          throw new HttpError(403, 'No tiene permisos para realizar esta acción.');
        }
      }
      const data = r.handler({ u: u as UsuarioDb, params, query, body });
      if (persistir && method !== 'GET') guardar(db);
      return { status: data === undefined ? 204 : 200, data };
    } catch (e) {
      if (persistir) guardar(db); // los contadores de intentos fallidos también se guardan
      if (e instanceof HttpError) {
        return { status: e.status, data: { title: e.detail, detail: e.detail, status: e.status, errors: e.errors } };
      }
      console.error('[mock] error interno', e);
      return { status: 500, data: { title: 'Error interno', status: 500 } };
    }
  };
}
