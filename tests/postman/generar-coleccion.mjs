// Genera la colección Postman de pruebas integrales (paso 7 del "orden de construcción"
// del plan de implementación). Ejecutar:  node tests/postman/generar-coleccion.mjs
// La colección solo necesita la cuenta del administrador: crea sus propios usuarios
// de prueba con correos únicos, de modo que puede correrse varias veces sobre la misma base.
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));

// ---------- DSL ----------
const v = (n) => `{{${n}}}`;
const lines = (...l) => l.flat().filter(Boolean);

/**
 * @param {string} nombre
 * @param {string} metodo
 * @param {string} ruta   ruta relativa a {{baseUrl}}
 * @param {object} o
 *   as: rol cuyo token se usa (admin, mesa, evaluador, inspector, autoridad, titular, bloqueo) o null
 *   body: objeto o string JSON (admite {{variables}})
 *   form: { datos: string, archivos: [src...] }  o  { datos, archivosDinamicos: 'nombreVariableReqs' }
 *   status: código esperado
 *   pre / test: líneas de script
 */
function req(nombre, metodo, ruta, o = {}) {
  const status = o.status ?? 200;
  const headers = [];
  if (o.as) headers.push({ key: 'Authorization', value: `Bearer ${v('token_' + o.as)}` });
  let body;
  if (o.form) {
    const formdata = [{ key: 'datos', type: 'text', value: o.form.datos }];
    for (const src of o.form.archivos ?? []) formdata.push({ key: 'archivos', type: 'file', src });
    body = { mode: 'formdata', formdata };
  } else if (o.body !== undefined) {
    headers.push({ key: 'Content-Type', value: 'application/json' });
    body = { mode: 'raw', raw: typeof o.body === 'string' ? o.body : JSON.stringify(o.body, null, 2), options: { raw: { language: 'json' } } };
  }
  const pre = lines(
    o.form?.archivosDinamicos && [
      `// Un archivo por cada requisito obligatorio del catálogo vigente`,
      `const reqsArchivos = JSON.parse(pm.collectionVariables.get('${o.form.archivosDinamicos}') || '[]');`,
      `pm.request.body.formdata.remove((p) => p.key === 'archivos');`,
      `reqsArchivos.forEach(() =>pm.request.body.formdata.add({ key: 'archivos', type: 'file', src: pm.environment.get('archivoPdf') || 'archivos/documento.pdf' }));`,
    ],
    o.pre ?? [],
  );
  const test = lines(
    `pm.test('HTTP ${status}', () => pm.response.to.have.status(${status}));`,
    `let j = null; try { j = pm.response.json(); } catch (e) { /* sin cuerpo */ }`,
    `const set = (k, val) => pm.collectionVariables.set(k, val);`,
    status >= 400 && status !== 401 && status !== 403 && status !== 404
      ? `pm.test('Error con mensaje para el usuario (RNF-23)', () => pm.expect(j && (j.detail || j.title)).to.be.a('string'));`
      : null,
    o.test ?? [],
  );
  const [path, query] = ruta.split('?');
  return {
    name: nombre,
    event: [
      ...(pre.length ? [{ listen: 'prerequest', script: { type: 'text/javascript', exec: pre } }] : []),
      { listen: 'test', script: { type: 'text/javascript', exec: test } },
    ],
    request: {
      method: metodo,
      header: headers,
      ...(body ? { body } : {}),
      url: {
        raw: `${v('baseUrl')}${ruta}`,
        host: [v('baseUrl')],
        path: path.split('/').filter(Boolean),
        ...(query ? { query: query.split('&').map((q) => { const [key, value = ''] = q.split('='); return { key, value }; }) } : {}),
      },
    },
  };
}
const carpeta = (name, descripcion, item) => ({ name, description: descripcion, item });

const esperaEstado = (estado) => `pm.test('Estado ${estado}', () => pm.expect(j.estado).to.eql('${estado}'));`;
const login = (rol, email, password = v('passwordPrueba')) =>
  req(`Login ${rol}`, 'POST', '/auth/login', {
    body: { email, password },
    test: [
      `pm.test('Devuelve token y roles', () => { pm.expect(j.token).to.be.a('string'); pm.expect(j.usuario.roles).to.be.an('array').that.is.not.empty; });`,
      `set('token_${rol}', j.token);`,
    ],
  });
const crearUsuario = (rol, rolApi) =>
  req(`Crear usuario ${rol}`, 'POST', '/usuarios', {
    as: 'admin',
    body: `{\n  "nombre": "Prueba ${rol} {{runId}}",\n  "email": "${rol}.{{runId}}@prueba.pe",\n  "password": "{{passwordPrueba}}",\n  "roles": ["${rolApi}"]\n}`,
    test: [`pm.test('Tiene id y rol', () => { pm.expect(j.id).to.be.a('number'); pm.expect(j.roles).to.include('${rolApi}'); });`, `set('id_${rol}', j.id);`],
  });
const preDatosSolicitud = (reqsVar, tipoVar, extra = '') => [
  `const reqs = JSON.parse(pm.collectionVariables.get('${reqsVar}'));`,
  `const g = (k) => pm.collectionVariables.get(k);`,
  `pm.collectionVariables.set('datos_solicitud', JSON.stringify({`,
  `  idEstablecimiento: +g('id_est'), idSede: +g('id_sede'), idTipoSolicitud: +g('${tipoVar}')${extra},`,
  `  documentos: reqs.map((r) => ({ idRequisito: r.idRequisito, tipoDocumento: 'Certificado', emisor: 'Municipalidad de prueba', fechaEmision: '2026-10-01', fechaVencimiento: r.tieneVigencia ? '2028-12-31' : null })),`,
  `}));`,
];
const guardarObligatorios = (nombreVar) => [
  `pm.test('Hay requisitos obligatorios', () => pm.expect(j.filter((r) => r.obligatorio)).to.not.be.empty);`,
  `set('${nombreVar}', JSON.stringify(j.filter((r) => r.obligatorio).map((r) => ({ idRequisito: r.idRequisito, tieneVigencia: r.tieneVigencia }))));`,
];
const fechaFutura = (varName, dias) => [`pm.collectionVariables.set('${varName}', new Date(Date.now() + ${dias} * 86400000).toISOString());`];
const respuestasPre = (itemsVar, outVar) => [
  `const items = JSON.parse(pm.collectionVariables.get('${itemsVar}'));`,
  `pm.collectionVariables.set('${outVar}', JSON.stringify(items.map((id) => ({ idItem: id, respuesta: 'SI' }))));`,
];

// ---------- Pruebas ----------
const items = [
  carpeta('00 Preparación', 'Salud de la API y sesión del administrador semilla (ADMIN_EMAIL / ADMIN_PASSWORD).', [
    req('Salud de la API', 'GET', '/health', { test: [] }),
    req('Login administrador', 'POST', '/auth/login', {
      body: `{\n  "email": "{{adminEmail}}",\n  "password": "{{adminPassword}}"\n}`,
      pre: [`pm.collectionVariables.set('runId', String(Date.now()));`],
      test: [`pm.test('Rol Administrador', () => pm.expect(j.usuario.roles).to.include('Administrador'));`, `set('token_admin', j.token);`],
    }),
  ]),

  carpeta('01 CUS-02 Gestionar usuarios y roles', 'RF-39. El administrador crea un usuario por rol para la prueba.', [
    crearUsuario('mesa', 'MesaPartes'),
    crearUsuario('evaluador', 'Evaluador'),
    crearUsuario('inspector', 'Inspector'),
    crearUsuario('autoridad', 'Autoridad'),
    crearUsuario('bloqueo', 'Titular'),
    req('Correo duplicado → 409', 'POST', '/usuarios', {
      as: 'admin',
      status: 409,
      body: `{\n  "nombre": "Duplicado",\n  "email": "mesa.{{runId}}@prueba.pe",\n  "password": "{{passwordPrueba}}",\n  "roles": ["MesaPartes"]\n}`,
    }),
    req('Listar evaluadores', 'GET', '/usuarios?rol=Evaluador', {
      as: 'admin',
      test: [`pm.test('Incluye al evaluador creado', () => pm.expect(j.map((u) => u.id)).to.include(+pm.collectionVariables.get('id_evaluador')));`],
    }),
  ]),

  carpeta('01b Crear cuenta (registro público, RF-39)', 'Cualquier persona crea su cuenta; siempre nace con el rol Titular. El titular de esta prueba se crea así.', [
    req('Registrar cuenta de titular', 'POST', '/auth/registro', {
      body: `{\n  "nombre": "Centro Médico Prueba {{runId}}",\n  "email": "titular.{{runId}}@prueba.pe",\n  "password": "{{passwordPrueba}}",\n  "roles": ["Administrador"]\n}`,
      test: [
        `pm.test('Entra directamente con token', () => pm.expect(j.token).to.be.a('string'));`,
        `pm.test('RNF-04: siempre Titular aunque pida otro rol', () => pm.expect(j.usuario.roles).to.eql(['Titular']));`,
        `set('token_titular', j.token);`,
      ],
    }),
    req('Una cuenta nueva no ve autorizaciones de otros titulares', 'GET', '/autorizaciones/alertas?dias=3650', {
      as: 'titular',
      test: [`pm.test('Lista vacía (privacidad)', () => pm.expect(j).to.eql([]));`],
    }),
    req('Correo ya registrado → 409', 'POST', '/auth/registro', {
      status: 409,
      body: `{\n  "nombre": "Duplicado",\n  "email": "titular.{{runId}}@prueba.pe",\n  "password": "{{passwordPrueba}}"\n}`,
    }),
    req('Contraseña débil → 400', 'POST', '/auth/registro', {
      status: 400,
      body: `{\n  "nombre": "Débil",\n  "email": "debil.{{runId}}@prueba.pe",\n  "password": "123"\n}`,
    }),
  ]),

  carpeta('02 CUS-01 Iniciar sesión (RNF-02, RNF-04)', 'Inicio de sesión de cada rol, credenciales inválidas, bloqueo tras 5 intentos y control de acceso por rol.', [
    login('mesa', `mesa.${v('runId')}@prueba.pe`),
    login('evaluador', `evaluador.${v('runId')}@prueba.pe`),
    login('inspector', `inspector.${v('runId')}@prueba.pe`),
    login('autoridad', `autoridad.${v('runId')}@prueba.pe`),
    login('titular', `titular.${v('runId')}@prueba.pe`),
    req('Contraseña incorrecta → 401', 'POST', '/auth/login', { status: 401, body: `{\n  "email": "mesa.{{runId}}@prueba.pe",\n  "password": "incorrecta"\n}` }),
    req('Sin token → 401', 'GET', '/auth/me', { status: 401 }),
    req('Usuario en sesión', 'GET', '/auth/me', { as: 'titular', test: [`pm.test('Es titular', () => pm.expect(j.roles).to.eql(['Titular']));`] }),
    ...[1, 2, 3, 4].map((n) =>
      req(`RNF-02 intento fallido ${n} → 401`, 'POST', '/auth/login', { status: 401, body: `{\n  "email": "bloqueo.{{runId}}@prueba.pe",\n  "password": "mala-${n}"\n}` }),
    ),
    req('RNF-02 intento fallido 5 → 423 bloqueada', 'POST', '/auth/login', { status: 423, body: `{\n  "email": "bloqueo.{{runId}}@prueba.pe",\n  "password": "mala-5"\n}` }),
    req('RNF-02 contraseña correcta con cuenta bloqueada → 423', 'POST', '/auth/login', { status: 423, body: `{\n  "email": "bloqueo.{{runId}}@prueba.pe",\n  "password": "{{passwordPrueba}}"\n}` }),
    req('RNF-04 titular no accede a la bandeja → 403', 'GET', '/expedientes/bandeja', { as: 'titular', status: 403 }),
    req('RNF-04 titular no accede a la bitácora → 403', 'GET', '/bitacora', { as: 'titular', status: 403 }),
    req('RNF-04 mesa de partes no crea usuarios → 403', 'POST', '/usuarios', {
      as: 'mesa',
      status: 403,
      body: { nombre: 'x', email: 'x@x.pe', password: 'Prueba123!', roles: ['Administrador'] },
    }),
  ]),

  carpeta('03 CUS-05 Catálogo de requisitos (RF-13 a RF-15)', 'Lectura del catálogo y versionado al modificar requisitos.', [
    req('Tipos de establecimiento', 'GET', '/catalogos/tipos-establecimiento', {
      as: 'titular',
      test: [`const t = j.find((x) => !x.requiereInternamiento) || j[0];`, `set('idTipoEst', t.idTipoEst);`, `pm.test('Tiene vigencia en años', () => pm.expect(t.plazoVigenciaAnios).to.be.above(0));`],
    }),
    req('Tipos de solicitud', 'GET', '/catalogos/tipos-solicitud', {
      as: 'titular',
      test: [
        `const c = (cod) => j.find((x) => x.codigo === cod).idTipoSolicitud;`,
        `set('id_sol_inicial', c('INICIAL')); set('id_sol_renovacion', c('RENOVACION')); set('id_sol_modificacion', c('MODIFICACION'));`,
      ],
    }),
    req('Especialidades (servicios)', 'GET', '/catalogos/especialidades', { as: 'titular', test: [`set('servicio1', j[0].nombreEspecialidad);`] }),
    req('Crear requisito opcional', 'POST', '/catalogos/requisitos', {
      as: 'admin',
      body: `{\n  "nombreRequisito": "Requisito temporal {{runId}}",\n  "descripcion": "Creado por la prueba integral",\n  "baseLegal": null,\n  "obligatorio": false,\n  "formatos": ["pdf"],\n  "tieneVigencia": false,\n  "idTipoEst": {{idTipoEst}},\n  "idTipoSolicitud": {{id_sol_modificacion}}\n}`,
      test: [`set('id_req_temp', j.idRequisito); set('version_catalogo', j.versionCatalogo);`],
    }),
    req('Modificar requisito crea nueva versión (RF-15)', 'PUT', `/catalogos/requisitos/${v('id_req_temp')}`, {
      as: 'admin',
      body: `{\n  "nombreRequisito": "Requisito temporal {{runId}} v2",\n  "descripcion": null,\n  "baseLegal": null,\n  "obligatorio": false,\n  "formatos": ["pdf", "jpg"],\n  "tieneVigencia": false,\n  "idTipoEst": {{idTipoEst}},\n  "idTipoSolicitud": {{id_sol_modificacion}}\n}`,
      test: [`pm.test('La versión del catálogo aumenta', () => pm.expect(j.versionCatalogo).to.be.above(+pm.collectionVariables.get('version_catalogo')));`, `set('id_req_temp', j.idRequisito);`],
    }),
    req('Desactivar requisito', 'DELETE', `/catalogos/requisitos/${v('id_req_temp')}`, { as: 'admin', status: 204 }),
    req('Titular no administra el catálogo → 403', 'DELETE', `/catalogos/requisitos/${v('id_req_temp')}`, { as: 'titular', status: 403 }),
  ]),

  carpeta('04 CUS-03 Registrar titular (RF-01)', '', [
    req('Titular aún no registrado → 404', 'GET', '/titulares/me', { as: 'titular', status: 404 }),
    req('Registrar titular persona jurídica', 'POST', '/titulares', {
      as: 'titular',
      pre: [
        `// RUC válido (módulo 11) y único por ejecución`,
        `const b = '20' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');`,
        `const w = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2]; let s = 0; for (let i = 0; i < 10; i++) s += w[i] * +b[i];`,
        `let d = 11 - (s % 11); if (d === 10) d = 0; if (d === 11) d = 1;`,
        `pm.collectionVariables.set('ruc', b + d);`,
      ],
      body: `{\n  "tipoPersona": "JURIDICA",\n  "tipoDoc": "RUC",\n  "numeroDoc": "{{ruc}}",\n  "ruc": "{{ruc}}",\n  "razonSocial": "Centro Médico Prueba {{runId}} S.A.C.",\n  "domicilioFiscal": "Av. Prueba 123, Lima",\n  "telefono": "014000000",\n  "correo": "titular.{{runId}}@prueba.pe",\n  "representanteLegal": { "tipoDoc": "DNI", "numeroDoc": "45678912", "nombres": "Representante", "apellidos": "Confidencial" }\n}`,
      test: [`set('id_titular', j.idTitular);`],
    }),
    req('Registrar dos veces → 409', 'POST', '/titulares', {
      as: 'titular',
      status: 409,
      body: `{\n  "tipoPersona": "JURIDICA", "tipoDoc": "RUC", "numeroDoc": "{{ruc}}", "ruc": "{{ruc}}",\n  "razonSocial": "Duplicado", "domicilioFiscal": "x", "correo": "dup@prueba.pe",\n  "representanteLegal": { "tipoDoc": "DNI", "numeroDoc": "45678912", "nombres": "A", "apellidos": "B" }\n}`,
    }),
  ]),

  carpeta('05 CUS-04 / CUS-24 Establecimiento y RENIPRESS (RF-02 a RF-06)', '', [
    req('CUS-24 código inexistente', 'POST', '/renipress/validar', {
      as: 'titular',
      body: { codigo: '12345670' },
      test: [`pm.test('No válido', () => pm.expect(j.valido).to.eql(false));`],
    }),
    req('CUS-24 código válido', 'POST', '/renipress/validar', {
      as: 'titular',
      pre: [`pm.collectionVariables.set('codigoIpress', String(Math.floor(Math.random() * 9e6) + 1e6).padStart(7, '0') + String(1 + Math.floor(Math.random() * 9)));`],
      body: `{ "codigo": "{{codigoIpress}}" }`,
      test: [`pm.test('Válido', () => pm.expect(j.valido).to.eql(true));`],
    }),
    req('Establecimiento sin sedes → 400', 'POST', '/establecimientos', {
      as: 'titular',
      status: 400,
      body: `{\n  "idTipoEst": {{idTipoEst}}, "codigoIpress": "{{codigoIpress}}", "nombreEstablecimiento": "Sin sedes",\n  "directorMedico": { "nombres": "Dr. Prueba", "numeroColegiatura": "012345" },\n  "servicios": ["{{servicio1}}"], "sedes": []\n}`,
    }),
    req('Registrar establecimiento con sede', 'POST', '/establecimientos', {
      as: 'titular',
      body: `{\n  "idTipoEst": {{idTipoEst}},\n  "codigoIpress": "{{codigoIpress}}",\n  "nombreEstablecimiento": "Centro Médico Prueba {{runId}}",\n  "directorMedico": { "nombres": "Dr. Juan Prueba", "numeroColegiatura": "012345" },\n  "servicios": ["{{servicio1}}"],\n  "telefono": "014000000",\n  "email": "contacto.{{runId}}@prueba.pe",\n  "horarioAtencion": "Lun-Vie 8:00-18:00",\n  "sedes": [\n    { "nombre": "Sede principal", "direccion": "Av. Brasil 500", "departamento": "Lima", "provincia": "Lima", "distrito": "Breña", "ubigeo": "150105" }\n  ]\n}`,
      test: [
        `set('id_est', j.idEstablecimiento); set('id_sede', j.sedes[0].idSede);`,
        `pm.test('RF-03 autoridad competente asignada', () => pm.expect(j.sedes[0].autoridadCompetente).to.be.a('string').and.not.empty);`,
        `pm.test('Estado Registrado', () => pm.expect(j.estado).to.eql('Registrado'));`,
      ],
    }),
    req('RF-06 mesa de partes busca por RUC', 'GET', `/establecimientos?ruc=${v('ruc')}`, {
      as: 'mesa',
      test: [`pm.test('Encuentra el establecimiento', () => pm.expect(j.map((e) => e.idEstablecimiento)).to.include(+pm.collectionVariables.get('id_est')));`],
    }),
  ]),

  carpeta('06 CUS-06 Registrar solicitud (RF-07, RF-08, RF-16)', '', [
    req('RF-08 requisitos del catálogo vigente', 'GET', `/catalogos/requisitos?idTipoEst=${v('idTipoEst')}&idTipoSolicitud=${v('id_sol_inicial')}`, { as: 'titular', test: guardarObligatorios('reqs_inicial') }),
    req('4a: sin requisitos obligatorios → 400', 'POST', '/solicitudes', {
      as: 'titular',
      status: 400,
      form: { datos: `{"idEstablecimiento": {{id_est}}, "idSede": {{id_sede}}, "idTipoSolicitud": {{id_sol_inicial}}, "documentos": []}` },
    }),
    req('Registrar solicitud con documentos', 'POST', '/solicitudes', {
      as: 'titular',
      pre: preDatosSolicitud('reqs_inicial', 'id_sol_inicial'),
      form: { datos: v('datos_solicitud'), archivosDinamicos: 'reqs_inicial' },
      test: [
        esperaEstado('Registrado'),
        `pm.test('Número de expediente único', () => pm.expect(j.numeroExpediente).to.match(/^EXP-\\d{4}-\\d+$/));`,
        `set('id_exp', j.idSolicitud); set('num_exp', j.numeroExpediente);`,
      ],
    }),
    req('Mis solicitudes', 'GET', '/solicitudes/mias', {
      as: 'titular',
      test: [`pm.test('Incluye el expediente', () => pm.expect(j.map((x) => x.idSolicitud)).to.include(+pm.collectionVariables.get('id_exp')));`],
    }),
  ]),

  carpeta('07 CUS-07 / CUS-08 Admisibilidad y asignación (RF-09 a RF-11)', '', [
    req('Bandeja de mesa de partes', 'GET', '/expedientes/bandeja', {
      as: 'mesa',
      test: [`pm.test('Contiene el expediente', () => pm.expect(j.map((x) => x.idSolicitud)).to.include(+pm.collectionVariables.get('id_exp')));`],
    }),
    req('Admisibilidad sin recibir → 409', 'POST', `/expedientes/${v('id_exp')}/admisibilidad`, { as: 'mesa', status: 409, body: { resultado: 'Admitido', motivo: 'x' } }),
    req('Recibir expediente', 'POST', `/expedientes/${v('id_exp')}/recibir`, { as: 'mesa', test: [esperaEstado('EnRevisionAdmisibilidad')] }),
    req('Observar por requisito incompleto', 'POST', `/expedientes/${v('id_exp')}/admisibilidad`, {
      as: 'mesa',
      body: { resultado: 'Observado', motivo: 'Requisitos incompletos', observaciones: [{ descripcion: 'La declaración jurada no está firmada', severidad: 'Moderada', plazoDias: 10 }] },
      test: [esperaEstado('Observado'), `set('id_obs_adm', j.observaciones.find((o) => o.origen === 'Admisibilidad').idObservacion);`],
    }),
    req('Titular completa el requisito (CUS-13)', 'POST', `/observaciones/${v('id_obs_adm')}/subsanacion`, {
      as: 'titular',
      form: { datos: `{"comentario": "Se adjunta la declaración firmada", "reemplazaIdRequisito": null}`, archivos: ['archivos/documento.pdf'] },
      test: [`pm.test('Subsanada', () => pm.expect(j.estado).to.eql('Subsanada'));`],
    }),
    req('Vuelve a revisión de admisibilidad', 'GET', `/expedientes/${v('id_exp')}`, { as: 'titular', test: [esperaEstado('EnRevisionAdmisibilidad')] }),
    req('Admitir', 'POST', `/expedientes/${v('id_exp')}/admisibilidad`, { as: 'mesa', body: { resultado: 'Admitido', motivo: 'Requisitos completos' }, test: [esperaEstado('Admitido')] }),
    req('Asignar evaluador', 'POST', `/expedientes/${v('id_exp')}/asignar`, {
      as: 'mesa',
      body: `{ "idEvaluador": {{id_evaluador}} }`,
      test: [esperaEstado('EnEvaluacion'), `pm.test('Evaluador asignado', () => pm.expect(j.idEvaluador).to.eql(+pm.collectionVariables.get('id_evaluador')));`],
    }),
  ]),

  carpeta('08 CUS-09 / CUS-12 Evaluación documental (RF-18, RF-24, RF-25)', '', [
    req('Evaluador consulta el expediente', 'GET', `/expedientes/${v('id_exp')}`, {
      as: 'evaluador',
      test: [
        `pm.test('Tiene documentos', () => pm.expect(j.documentos).to.not.be.empty);`,
        `set('id_doc1', j.documentos[0].idDocumento); set('id_req_doc1', j.documentos[0].idRequisito);`,
        `set('docs_eval', JSON.stringify(j.documentos.map((d) => d.idDocumento)));`,
      ],
    }),
    req('Documento no conforme sin observación → 400', 'POST', `/expedientes/${v('id_exp')}/evaluacion-documental`, {
      as: 'evaluador',
      status: 400,
      body: `{ "documentos": [{ "idDocumento": {{id_doc1}}, "conforme": false }], "observaciones": [] }`,
    }),
    req('Evaluar con observación', 'POST', `/expedientes/${v('id_exp')}/evaluacion-documental`, {
      as: 'evaluador',
      pre: [
        `const ids = JSON.parse(pm.collectionVariables.get('docs_eval')); const d1 = +pm.collectionVariables.get('id_doc1');`,
        `pm.collectionVariables.set('cuerpo_eval', JSON.stringify({ documentos: ids.map((id) => ({ idDocumento: id, conforme: id !== d1, comentario: id === d1 ? 'Ilegible' : '' })), observaciones: [{ descripcion: 'El documento presentado es ilegible', severidad: 'Moderada', plazoDias: 10 }] }));`,
      ],
      body: v('cuerpo_eval'),
      test: [esperaEstado('Observado'), `set('id_obs_doc', j.observaciones.find((o) => o.origen === 'Documental').idObservacion);`],
    }),
    req('No se programa inspección con observaciones → 409', 'POST', `/expedientes/${v('id_exp')}/inspecciones`, {
      as: 'evaluador',
      status: 409,
      pre: fechaFutura('fecha_insp', 3),
      body: `{ "idSede": {{id_sede}}, "fechaProgramada": "{{fecha_insp}}", "idInspectores": [{{id_inspector}}], "tipoInspeccion": "Inicial" }`,
    }),
  ]),

  carpeta('09 CUS-13 / CUS-14 Subsanación y verificación (RF-17, RF-26, RF-27)', '', [
    req('Subsanar reemplazando el documento', 'POST', `/observaciones/${v('id_obs_doc')}/subsanacion`, {
      as: 'titular',
      form: { datos: `{"comentario": "Se reemplaza por una copia legible", "reemplazaIdRequisito": {{id_req_doc1}}}`, archivos: ['archivos/documento.pdf'] },
      test: [`pm.test('Subsanada', () => pm.expect(j.estado).to.eql('Subsanada'));`],
    }),
    req('Expediente subsanado con versión 2', 'GET', `/expedientes/${v('id_exp')}`, {
      as: 'titular',
      test: [
        esperaEstado('Subsanado'),
        `const d = j.documentos.find((x) => x.idRequisito === +pm.collectionVariables.get('id_req_doc1'));`,
        `pm.test('RF-17 nueva versión', () => pm.expect(d.version).to.eql(2));`,
        `set('id_doc1_v2', d.idDocumento);`,
      ],
    }),
    req('RF-17 se conserva la versión anterior', 'GET', `/documentos/${v('id_doc1_v2')}/versiones`, {
      as: 'evaluador',
      test: [`pm.test('Dos versiones', () => pm.expect(j.length).to.eql(2));`],
    }),
    req('Verificar: no levantada', 'POST', `/observaciones/${v('id_obs_doc')}/verificacion`, {
      as: 'evaluador',
      body: { resultado: 'NoLevantada', comentario: 'Falta el sello del emisor' },
      test: [`pm.test('No levantada', () => pm.expect(j.estado).to.eql('NoLevantada'));`],
    }),
    req('Expediente vuelve a Observado', 'GET', `/expedientes/${v('id_exp')}`, { as: 'titular', test: [esperaEstado('Observado')] }),
    req('Subsanar nuevamente', 'POST', `/observaciones/${v('id_obs_doc')}/subsanacion`, {
      as: 'titular',
      form: { datos: `{"comentario": "Se adjunta constancia del sello", "reemplazaIdRequisito": null}`, archivos: ['archivos/foto.jpg'] },
    }),
    req('Verificar: levantada', 'POST', `/observaciones/${v('id_obs_doc')}/verificacion`, {
      as: 'evaluador',
      body: { resultado: 'Levantada', comentario: 'Conforme' },
      test: [`pm.test('Levantada', () => pm.expect(j.estado).to.eql('Levantada'));`],
    }),
  ]),

  carpeta('10 CUS-10 / CUS-11 Inspección (RF-20 a RF-24)', '', [
    req('Programar inspección', 'POST', `/expedientes/${v('id_exp')}/inspecciones`, {
      as: 'evaluador',
      pre: fechaFutura('fecha_insp', 3),
      body: `{ "idSede": {{id_sede}}, "fechaProgramada": "{{fecha_insp}}", "idInspectores": [{{id_inspector}}], "tipoInspeccion": "Inicial" }`,
      test: [`set('id_insp', j.idInspeccion);`, `pm.test('RF-22 lista de verificación generada', () => pm.expect(j.listaVerificacion).to.not.be.empty);`, `pm.test('Programada', () => pm.expect(j.estado).to.eql('Programada'));`],
    }),
    req('Expediente con inspección programada', 'GET', `/expedientes/${v('id_exp')}`, { as: 'titular', test: [esperaEstado('InspeccionProgramada')] }),
    req('Bandeja del inspector', 'GET', '/inspecciones/mias', {
      as: 'inspector',
      test: [`pm.test('Incluye la inspección', () => pm.expect(j.map((i) => i.idInspeccion)).to.include(+pm.collectionVariables.get('id_insp')));`],
    }),
    req('3a: no se pudo realizar', 'POST', `/inspecciones/${v('id_insp')}/no-realizada`, {
      as: 'inspector',
      body: { motivo: 'Local cerrado en el horario programado' },
      test: [`pm.test('No realizada', () => pm.expect(j.estado).to.eql('NoRealizada'));`],
    }),
    req('RF-21 reprogramar', 'POST', `/inspecciones/${v('id_insp')}/reprogramar`, {
      as: 'evaluador',
      pre: fechaFutura('fecha_insp', 5),
      body: `{ "fechaProgramada": "{{fecha_insp}}", "motivo": "Local cerrado en la primera visita" }`,
      test: [`pm.test('Reprogramada', () => pm.expect(j.estado).to.eql('Reprogramada'));`],
    }),
    req('Inspector abre la lista de verificación', 'GET', `/inspecciones/${v('id_insp')}`, {
      as: 'inspector',
      test: [`set('items_insp', JSON.stringify(j.listaVerificacion.map((i) => i.idItem)));`],
    }),
    req('Resultado sin acta → 400', 'POST', `/inspecciones/${v('id_insp')}/resultado`, {
      as: 'inspector',
      status: 400,
      pre: respuestasPre('items_insp', 'respuestas_insp'),
      form: { datos: `{"respuestas": {{respuestas_insp}}, "hallazgos": [], "conclusion": "Conforme"}` },
    }),
    req('Registrar resultado con hallazgo', 'POST', `/inspecciones/${v('id_insp')}/resultado`, {
      as: 'inspector',
      pre: respuestasPre('items_insp', 'respuestas_insp'),
      form: {
        datos: `{"respuestas": {{respuestas_insp}}, "hallazgos": [{"descripcion": "Falta señalización en la escalera", "severidad": "Leve", "plazoDias": 5}], "conclusion": "ConObservaciones"}`,
        archivos: ['archivos/documento.pdf', 'archivos/foto.jpg'],
      },
      test: [`pm.test('Realizada', () => pm.expect(j.estado).to.eql('Realizada'));`, `pm.test('Evidencias guardadas', () => pm.expect(j.evidencias.length).to.eql(2));`],
    }),
    req('6a: el expediente pasa a Observado', 'GET', `/expedientes/${v('id_exp')}`, {
      as: 'titular',
      test: [esperaEstado('Observado'), `set('id_obs_insp', j.observaciones.find((o) => o.origen === 'Inspeccion').idObservacion);`],
    }),
    req('Informe con observaciones abiertas → 409', 'POST', `/expedientes/${v('id_exp')}/informe-tecnico`, {
      as: 'evaluador',
      status: 409,
      body: { conclusion: 'Favorable', resumen: 'Intento de informe con observaciones abiertas.' },
    }),
    req('Titular subsana el hallazgo', 'POST', `/observaciones/${v('id_obs_insp')}/subsanacion`, {
      as: 'titular',
      form: { datos: `{"comentario": "Se instaló la señalización", "reemplazaIdRequisito": null}`, archivos: ['archivos/foto.jpg'] },
    }),
    req('CUS-14 el inspector verifica', 'POST', `/observaciones/${v('id_obs_insp')}/verificacion`, {
      as: 'inspector',
      body: { resultado: 'Levantada', comentario: 'Verificado con fotografías' },
      test: [`pm.test('Levantada', () => pm.expect(j.estado).to.eql('Levantada'));`],
    }),
  ]),

  carpeta('11 CUS-15 / CUS-16 Informe técnico y decisión (RF-28 a RF-32)', '', [
    req('Resumen demasiado corto → 400', 'POST', `/expedientes/${v('id_exp')}/informe-tecnico`, { as: 'evaluador', status: 400, body: { conclusion: 'Favorable', resumen: 'Corto' } }),
    req('Registrar informe técnico', 'POST', `/expedientes/${v('id_exp')}/informe-tecnico`, {
      as: 'evaluador',
      body: { conclusion: 'Favorable', resumen: 'Documentación conforme tras subsanación e inspección con hallazgo levantado.', recomendaciones: 'Aprobar' },
      test: [esperaEstado('EnDecision')],
    }),
    req('El titular no decide → 403', 'POST', `/expedientes/${v('id_exp')}/decision`, {
      as: 'titular',
      status: 403,
      form: { datos: `{"resultado": "Aprobado", "fundamento": "x", "numeroResolucion": "x", "serviciosAutorizados": []}`, archivos: ['archivos/documento.pdf'] },
    }),
    req('Sin resolución adjunta → 400', 'POST', `/expedientes/${v('id_exp')}/decision`, {
      as: 'autoridad',
      status: 400,
      form: { datos: `{"resultado": "Aprobado", "fundamento": "Informe favorable", "numeroResolucion": "RD-{{runId}}", "serviciosAutorizados": ["{{servicio1}}"]}` },
    }),
    req('Aprobar', 'POST', `/expedientes/${v('id_exp')}/decision`, {
      as: 'autoridad',
      form: { datos: `{"resultado": "Aprobado", "fundamento": "Informe técnico favorable", "numeroResolucion": "RD-{{runId}}", "serviciosAutorizados": ["{{servicio1}}"]}`, archivos: ['archivos/documento.pdf'] },
      test: [esperaEstado('Aprobado'), `pm.test('Decisión registrada', () => pm.expect(j.decision.numeroResolucion).to.eql('RD-' + pm.collectionVariables.get('runId')));`],
    }),
    req('RF-32 autorización otorgada', 'GET', '/autorizaciones/mias', {
      as: 'titular',
      test: [
        `const a = j.find((x) => x.idEstablecimiento === +pm.collectionVariables.get('id_est'));`,
        `pm.test('Vigente con servicios', () => { pm.expect(a.estado).to.eql('Vigente'); pm.expect(a.serviciosAutorizados).to.include(pm.collectionVariables.get('servicio1')); });`,
        `set('id_aut', a.idAutorizacion); set('num_aut', a.numeroAutorizacion);`,
      ],
    }),
  ]),

  carpeta('12 RF-30 No se aprueba con requisitos sin cumplir', 'Segundo expediente (modificación) con un documento no conforme que no se reemplaza.', [
    req('Requisitos de modificación', 'GET', `/catalogos/requisitos?idTipoEst=${v('idTipoEst')}&idTipoSolicitud=${v('id_sol_modificacion')}`, { as: 'titular', test: guardarObligatorios('reqs_mod') }),
    req('Registrar modificación', 'POST', '/solicitudes', {
      as: 'titular',
      pre: preDatosSolicitud('reqs_mod', 'id_sol_modificacion'),
      form: { datos: v('datos_solicitud'), archivosDinamicos: 'reqs_mod' },
      test: [`set('id_exp2', j.idSolicitud);`],
    }),
    req('Recibir', 'POST', `/expedientes/${v('id_exp2')}/recibir`, { as: 'mesa' }),
    req('Admitir', 'POST', `/expedientes/${v('id_exp2')}/admisibilidad`, { as: 'mesa', body: { resultado: 'Admitido', motivo: 'Completo' } }),
    req('Asignar', 'POST', `/expedientes/${v('id_exp2')}/asignar`, { as: 'mesa', body: `{ "idEvaluador": {{id_evaluador}} }`, test: [`set('id_doc2', j.documentos[0].idDocumento);`] }),
    req('Documento no conforme', 'POST', `/expedientes/${v('id_exp2')}/evaluacion-documental`, {
      as: 'evaluador',
      body: `{ "documentos": [{ "idDocumento": {{id_doc2}}, "conforme": false }], "observaciones": [{ "descripcion": "Documento vencido", "severidad": "Grave", "plazoDias": 5 }] }`,
      test: [`set('id_obs2', j.observaciones[0].idObservacion);`],
    }),
    req('Subsanar sin reemplazar el documento', 'POST', `/observaciones/${v('id_obs2')}/subsanacion`, {
      as: 'titular',
      form: { datos: `{"comentario": "Adjunto aclaración", "reemplazaIdRequisito": null}`, archivos: ['archivos/documento.pdf'] },
    }),
    req('Levantar observación', 'POST', `/observaciones/${v('id_obs2')}/verificacion`, { as: 'evaluador', body: { resultado: 'Levantada', comentario: 'Aclaración recibida' } }),
    req('Programar inspección', 'POST', `/expedientes/${v('id_exp2')}/inspecciones`, {
      as: 'evaluador',
      pre: fechaFutura('fecha_insp2', 2),
      body: `{ "idSede": {{id_sede}}, "fechaProgramada": "{{fecha_insp2}}", "idInspectores": [{{id_inspector}}], "tipoInspeccion": "Inicial" }`,
      test: [`set('id_insp2', j.idInspeccion); set('items_insp2', JSON.stringify(j.listaVerificacion.map((i) => i.idItem)));`],
    }),
    req('Inspección conforme', 'POST', `/inspecciones/${v('id_insp2')}/resultado`, {
      as: 'inspector',
      pre: respuestasPre('items_insp2', 'respuestas_insp2'),
      form: { datos: `{"respuestas": {{respuestas_insp2}}, "hallazgos": [], "conclusion": "Conforme"}`, archivos: ['archivos/documento.pdf'] },
    }),
    req('Informe técnico', 'POST', `/expedientes/${v('id_exp2')}/informe-tecnico`, { as: 'evaluador', body: { conclusion: 'Favorable', resumen: 'Inspección conforme; revisar requisito documental.' }, test: [esperaEstado('EnDecision')] }),
    req('RF-30 aprobar → 409', 'POST', `/expedientes/${v('id_exp2')}/decision`, {
      as: 'autoridad',
      status: 409,
      form: { datos: `{"resultado": "Aprobado", "fundamento": "x", "numeroResolucion": "RD-M-{{runId}}", "serviciosAutorizados": ["{{servicio1}}"]}`, archivos: ['archivos/documento.pdf'] },
    }),
    req('Denegar sí está permitido', 'POST', `/expedientes/${v('id_exp2')}/decision`, {
      as: 'autoridad',
      form: { datos: `{"resultado": "Denegado", "fundamento": "Requisito obligatorio no subsanado", "numeroResolucion": "RD-M-{{runId}}", "serviciosAutorizados": []}`, archivos: ['archivos/documento.pdf'] },
      test: [esperaEstado('Denegado')],
    }),
  ]),

  carpeta('13 CUS-17 Solicitar renovación (RF-12)', '', [
    req('Requisitos de renovación', 'GET', `/catalogos/requisitos?idTipoEst=${v('idTipoEst')}&idTipoSolicitud=${v('id_sol_renovacion')}`, { as: 'titular', test: guardarObligatorios('reqs_ren') }),
    req('Renovación sin autorización anterior → 400', 'POST', '/solicitudes', {
      as: 'titular',
      status: 400,
      pre: preDatosSolicitud('reqs_ren', 'id_sol_renovacion'),
      form: { datos: v('datos_solicitud'), archivosDinamicos: 'reqs_ren' },
    }),
    req('Renovación vinculada', 'POST', '/solicitudes', {
      as: 'titular',
      pre: preDatosSolicitud('reqs_ren', 'id_sol_renovacion', ", idAutorizacionAnterior: +g('id_aut')"),
      form: { datos: v('datos_solicitud'), archivosDinamicos: 'reqs_ren' },
      test: [`set('id_exp_ren', j.idSolicitud);`],
    }),
    req('El expediente guarda la autorización anterior', 'GET', `/expedientes/${v('id_exp_ren')}`, {
      as: 'titular',
      test: [`pm.test('Vinculada', () => pm.expect(j.idAutorizacionAnterior).to.eql(+pm.collectionVariables.get('id_aut')));`],
    }),
  ]),

  carpeta('14 CUS-18 Cambio de datos (RF-34, RF-35)', '', [
    req('Registrar cambio de dirección', 'POST', `/establecimientos/${v('id_est')}/cambios`, {
      as: 'titular',
      body: { campo: 'direccion', valorNuevo: 'Av. Brasil 520', sustento: 'Renumeración municipal' },
      test: [`pm.test('Conserva el valor anterior', () => pm.expect(j.valorAnterior).to.eql('Av. Brasil 500'));`],
    }),
    req('Historial de cambios', 'GET', `/establecimientos/${v('id_est')}/cambios`, { as: 'evaluador', test: [`pm.test('Tiene el cambio', () => pm.expect(j.length).to.be.at.least(1));`] }),
    req('Línea de tiempo del establecimiento', 'GET', `/establecimientos/${v('id_est')}/linea-tiempo`, { as: 'titular', test: [`pm.test('Con eventos', () => pm.expect(j).to.not.be.empty);`] }),
  ]),

  carpeta('15 CUS-19 / CUS-20 Expediente, bandejas y documentos (RF-18, RF-19, RF-33, RF-35, RF-36)', '', [
    req('Línea de tiempo del expediente', 'GET', `/expedientes/${v('id_exp')}/linea-tiempo`, { as: 'titular', test: [`pm.test('Con eventos', () => pm.expect(j.length).to.be.above(5));`] }),
    req('Bandeja del evaluador', 'GET', '/expedientes/bandeja', {
      as: 'evaluador',
      test: [`pm.test('Expedientes asignados', () => pm.expect(j.map((x) => x.idSolicitud)).to.include(+pm.collectionVariables.get('id_exp')));`],
    }),
    req('Bandeja de la autoridad filtrada', 'GET', '/expedientes/bandeja?estado=Aprobado', {
      as: 'autoridad',
      test: [`pm.test('Solo aprobados', () => pm.expect(j.every((x) => x.estado === 'Aprobado')).to.eql(true));`],
    }),
    req('RF-18 enlace de descarga firmado', 'GET', `/documentos/${v('id_doc1_v2')}/descarga`, { as: 'titular', test: [`pm.test('Devuelve URL', () => pm.expect(j.url).to.be.a('string'));`] }),
    req('RF-19 alertas de documentos', 'GET', '/documentos/alertas?dias=30', { as: 'titular', test: [`pm.test('Lista', () => pm.expect(j).to.be.an('array'));`] }),
    req('RF-33 alertas de autorizaciones', 'GET', '/autorizaciones/alertas?dias=90', { as: 'autoridad', test: [`pm.test('Lista', () => pm.expect(j).to.be.an('array'));`] }),
  ]),

  carpeta('16 CUS-21 Consulta pública (RF-37, RF-38, RNF-10)', 'Sin token.', [
    req('Buscar por número de autorización', 'GET', `/publico/establecimientos?numeroAutorizacion=${v('num_aut')}`, {
      test: [
        `pm.test('Un resultado vigente', () => { pm.expect(j.length).to.eql(1); pm.expect(j[0].estadoAutorizacion).to.eql('Vigente'); });`,
        `pm.test('RNF-10 sin datos personales ni internos', () => {`,
        `  const prohibidos = ['ruc', 'rucTitular', 'representanteLegal', 'idTitular', 'codigoIpress', 'observaciones', 'documentos', 'directorMedico'];`,
        `  prohibidos.forEach((k) => pm.expect(j[0]).to.not.have.property(k));`,
        `  pm.expect(pm.response.text()).to.not.include('Confidencial');`,
        `  pm.expect(pm.response.text()).to.not.include(pm.collectionVariables.get('ruc'));`,
        `});`,
      ],
    }),
    req('Buscar por RUC sin exponerlo', 'GET', `/publico/establecimientos?ruc=${v('ruc')}`, { test: [`pm.test('Encuentra', () => pm.expect(j.length).to.be.at.least(1));`] }),
    req('Sin criterios → 400', 'GET', '/publico/establecimientos', { status: 400 }),
  ]),

  carpeta('17 CUS-22 / CUS-23 Bitácora y reportes (RF-41, RF-42)', '', [
    req('Bitácora de cambios de estado', 'GET', '/bitacora?accion=CAMBIAR_ESTADO&pagina=1&tamanoPagina=50', {
      as: 'admin',
      test: [`pm.test('Registra cambios de estado', () => pm.expect(j.total).to.be.above(10));`],
    }),
    req('Bitácora por usuario', 'GET', `/bitacora?usuario=titular.${v('runId')}`, { as: 'admin', test: [`pm.test('Tiene registros del titular', () => pm.expect(j.items).to.not.be.empty);`] }),
    req('Reporte por estado', 'GET', '/reportes/expedientes-por-estado', {
      as: 'autoridad',
      test: [`pm.test('Incluye aprobados', () => pm.expect(j.map((r) => r.clave)).to.include('Aprobado'));`],
    }),
    req('Reporte por jurisdicción', 'GET', '/reportes/expedientes-por-jurisdiccion', { as: 'admin', test: [`pm.test('Con datos', () => pm.expect(j).to.not.be.empty);`] }),
    req('Tiempos de atención', 'GET', '/reportes/tiempos-atencion', {
      as: 'admin',
      test: [`pm.test('Hay resueltos', () => pm.expect(j.reduce((a, t) => a + t.expedientesResueltos, 0)).to.be.at.least(2));`],
    }),
    req('El titular no ve reportes → 403', 'GET', '/reportes/expedientes-por-estado', { as: 'titular', status: 403 }),
  ]),
];

const coleccion = {
  info: {
    name: 'Autorización Sanitaria – Pruebas integrales',
    description:
      'Pruebas integrales por caso de uso (CUS-01 a CUS-24). Se ejecutan en orden: cada carpeta usa variables de las anteriores.\n' +
      'Generado por tests/postman/generar-coleccion.mjs: no editar a mano, modificar el generador.',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  variable: [{ key: 'runId', value: '' }],
  item: items,
};

const entorno = (nombre, baseUrl, adminEmail, adminPassword) => ({
  name: nombre,
  values: [
    { key: 'baseUrl', value: baseUrl, enabled: true },
    { key: 'adminEmail', value: adminEmail, enabled: true },
    { key: 'adminPassword', value: adminPassword, enabled: true, type: 'secret' },
    { key: 'passwordPrueba', value: 'Prueba123!', enabled: true },
    { key: 'archivoPdf', value: 'archivos/documento.pdf', enabled: true },
  ],
});

writeFileSync(join(DIR, 'AutorizacionSanitaria.postman_collection.json'), JSON.stringify(coleccion, null, 2));
writeFileSync(join(DIR, 'mock.postman_environment.json'), JSON.stringify(entorno('Mock local (npm run api:mock)', 'http://localhost:8080/api', 'admin@salud.gob.pe', 'Demo123!'), null, 2));
writeFileSync(join(DIR, 'docker.postman_environment.json'), JSON.stringify(entorno('Docker (https://localhost)', 'https://localhost/api', 'admin@salud.gob.pe', 'CAMBIAR_POR_ADMIN_PASSWORD'), null, 2));
const total = items.reduce((a, c) => a + c.item.length, 0);
console.log(`Colección generada: ${items.length} carpetas, ${total} peticiones.`);
