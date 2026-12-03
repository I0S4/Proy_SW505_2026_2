// Recorre los casos de uso a través de la capa de servicios del frontend contra la API
// simulada. Comprueba que el contrato (docs/contrato-api.md) cubre el flujo completo;
// los mismos pasos están en la colección Postman contra la API real.
import { beforeEach, describe, expect, it } from 'vitest';
import { ApiError, tokenStore, TransporteSimulado, usarTransporte } from '../api/client';
import {
  authApi,
  autorizacionesApi,
  catalogosApi,
  documentosApi,
  establecimientosApi,
  expedientesApi,
  inspeccionesApi,
  observacionesApi,
  publicoApi,
  titularesApi,
  bitacoraApi,
  reportesApi,
} from '../api/services';
import type { DocumentoMeta, Requisito } from '../api/types';
import { PASSWORD_DEMO } from './db';
import { crearMockFetch, reiniciarMock } from './server';

const pdf = (n: string) => new File(['%PDF-1.4 contenido'], n, { type: 'application/pdf' });
const manana = () => new Date(Date.now() + 2 * 86_400_000).toISOString();

async function login(email: string) {
  tokenStore.clear();
  const r = await authApi.login({ email, password: PASSWORD_DEMO });
  tokenStore.set(r.token);
  return r.usuario;
}

async function esperarError(p: Promise<unknown>, status: number): Promise<ApiError> {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).status).toBe(status);
    return e as ApiError;
  }
  throw new Error(`Se esperaba un error ${status}`);
}

function metas(reqs: Requisito[]): { documentos: DocumentoMeta[]; archivos: File[] } {
  const obligatorios = reqs.filter((r) => r.obligatorio);
  return {
    documentos: obligatorios.map((r) => ({
      idRequisito: r.idRequisito,
      tipoDocumento: 'Certificado',
      emisor: 'Municipalidad',
      fechaEmision: '2026-10-01',
      fechaVencimiento: r.tieneVigencia ? '2027-10-01' : null,
    })),
    archivos: obligatorios.map((r) => pdf(`req-${r.idRequisito}.pdf`)),
  };
}

beforeEach(() => {
  usarTransporte(new TransporteSimulado(crearMockFetch({ persistir: false })));
  reiniciarMock(false);
  tokenStore.clear();
});

describe('Seguridad (CUS-01, RNF-02, RNF-04)', () => {
  it('rechaza credenciales incorrectas y bloquea tras 5 intentos', async () => {
    for (let i = 0; i < 4; i++) {
      await esperarError(authApi.login({ email: 'mesa@salud.gob.pe', password: 'mala' }), 401);
    }
    await esperarError(authApi.login({ email: 'mesa@salud.gob.pe', password: 'mala' }), 423);
    // Aun con la contraseña correcta sigue bloqueada
    await esperarError(authApi.login({ email: 'mesa@salud.gob.pe', password: PASSWORD_DEMO }), 423);
  });

  it('impide que un titular use la bandeja interna', async () => {
    await login('titular@demo.pe');
    await esperarError(expedientesApi.bandeja(), 403);
  });

  it('sin token responde 401', async () => {
    await esperarError(expedientesApi.bandeja(), 401);
  });
});

describe('Registro público de cuentas (RF-39)', () => {
  it('crea una cuenta de titular, entra con ella y no permite elegir otro rol', async () => {
    const r = await authApi.registrar({ nombre: 'Clínica Nueva', email: 'nueva@clinica.pe', password: 'Clave123!', roles: ['Administrador'] } as never);
    expect(r.usuario.roles).toEqual(['Titular']);
    tokenStore.set(r.token);
    expect((await authApi.me()).email).toBe('nueva@clinica.pe');
    await esperarError(expedientesApi.bandeja(), 403); // sigue siendo titular
    // Sin datos de titular no ve autorizaciones ni alertas de otros (privacidad)
    expect(await autorizacionesApi.alertas(90)).toEqual([]);
    expect(await autorizacionesApi.mias()).toEqual([]);
    expect(await documentosApi.alertas(30)).toEqual([]);
    // Con la cuenta nueva ya puede registrar sus datos (CUS-03)
    await esperarError(titularesApi.miTitular(), 404);
    // Y luego iniciar sesión normalmente
    tokenStore.clear();
    expect((await authApi.login({ email: 'nueva@clinica.pe', password: 'Clave123!' })).usuario.nombre).toBe('Clínica Nueva');
  });

  it('rechaza correo duplicado y contraseña débil', async () => {
    await esperarError(authApi.registrar({ nombre: 'X', email: 'titular@demo.pe', password: 'Clave123!' }), 409);
    const e = await esperarError(authApi.registrar({ nombre: 'X', email: 'x@y.pe', password: 'debil' }), 400);
    expect(e.fieldErrors.password).toBeDefined();
  });
});

describe('CUN-01 completo: registro → admisión → evaluación → inspección → decisión', () => {
  it('recorre todos los estados y publica la autorización', async () => {
    // CUS-03 Registrar titular
    await login('titular2@demo.pe');
    await esperarError(titularesApi.miTitular(), 404);
    await titularesApi.registrar({
      tipoPersona: 'JURIDICA', tipoDoc: 'RUC', numeroDoc: '20601234567', ruc: '20601234567',
      razonSocial: 'Centro Médico Vida S.A.C.', domicilioFiscal: 'Jr. Cusco 120, Lima', correo: 'vida@demo.pe',
      representanteLegal: { tipoDoc: 'DNI', numeroDoc: '45678912', nombres: 'María', apellidos: 'López' },
    });

    // CUS-24 Validar RENIPRESS y CUS-04 Registrar establecimiento
    expect((await establecimientosApi.validarRenipress('00045670')).valido).toBe(false);
    expect((await establecimientosApi.validarRenipress('00045671')).valido).toBe(true);
    const est = await establecimientosApi.registrar({
      idTipoEst: 1, codigoIpress: '00045671', nombreEstablecimiento: 'Centro Médico Vida',
      directorMedico: { nombres: 'Dr. Juan Pérez', numeroColegiatura: '012345' },
      servicios: ['Medicina general', 'Cardiología'],
      sedes: [{ nombre: 'Sede Breña', direccion: 'Av. Brasil 500', departamento: 'Lima', provincia: 'Lima', distrito: 'Breña', ubigeo: '150105' }],
    });
    expect(est.sedes[0].autoridadCompetente).toBe('DIRIS Lima Centro');

    // CUS-06 Registrar solicitud: primero sin un requisito obligatorio (4a)
    const reqs = await catalogosApi.requisitos(1, 1);
    const { documentos, archivos } = metas(reqs);
    const base = { idEstablecimiento: est.idEstablecimiento, idSede: est.sedes[0].idSede, idTipoSolicitud: 1 };
    const err = await esperarError(expedientesApi.registrar({ ...base, documentos: documentos.slice(1) }, archivos.slice(1)), 400);
    expect(err.message).toMatch(/Falta adjuntar/);
    const creada = await expedientesApi.registrar({ ...base, documentos }, archivos);
    expect(creada.estado).toBe('Registrado');
    expect(creada.numeroExpediente).toMatch(/^EXP-\d{4}-\d{6}$/);
    const id = creada.idSolicitud;

    // CUS-07 y CUS-08
    await login('mesa@salud.gob.pe');
    expect((await expedientesApi.bandeja()).some((x) => x.idSolicitud === id)).toBe(true);
    await expedientesApi.recibir(id);
    await expedientesApi.admisibilidad(id, { resultado: 'Admitido', motivo: 'Completo' });
    const evaluador = (await (await import('../api/services')).usuariosApi.listar('Evaluador'))[0];
    let exp = await expedientesApi.asignar(id, evaluador.id);
    expect(exp.estado).toBe('EnEvaluacion');

    // CUS-09 + CUS-12: el plano no es conforme
    await login('evaluador@salud.gob.pe');
    const plano = exp.documentos.find((d) => d.nombreRequisito?.startsWith('Plano'))!;
    exp = await expedientesApi.evaluarDocumentos(id, {
      documentos: exp.documentos.map((d) => ({ idDocumento: d.idDocumento, conforme: d.idDocumento !== plano.idDocumento })),
      observaciones: [{ descripcion: 'El plano no tiene firma del arquitecto', severidad: 'Moderada', plazoDias: 10 }],
    });
    expect(exp.estado).toBe('Observado');

    // CUS-13: el titular reemplaza el plano (RF-17: se conserva la versión anterior)
    await login('titular2@demo.pe');
    const obs1 = exp.observaciones[0];
    await observacionesApi.subsanar(obs1.idObservacion, 'Se adjunta plano firmado', [pdf('plano-v2.pdf')], plano.idRequisito);
    exp = await expedientesApi.obtener(id);
    expect(exp.estado).toBe('Subsanado');
    const planoNuevo = exp.documentos.find((d) => d.idRequisito === plano.idRequisito)!;
    expect(planoNuevo.version).toBe(2);
    expect(await documentosApi.versiones(planoNuevo.idDocumento)).toHaveLength(2);

    // CUS-14 y CUS-10
    await login('evaluador@salud.gob.pe');
    await observacionesApi.verificar(obs1.idObservacion, { resultado: 'Levantada', comentario: 'Plano conforme' });
    const insp = await expedientesApi.programarInspeccion(id, {
      idSede: est.sedes[0].idSede, fechaProgramada: manana(), idInspectores: [6], tipoInspeccion: 'Inicial',
    });
    expect(insp.listaVerificacion.length).toBeGreaterThan(5);

    // CUS-11 con hallazgo (6a → Observado)
    await login('inspector@salud.gob.pe');
    expect((await inspeccionesApi.mias()).map((i) => i.idInspeccion)).toContain(insp.idInspeccion);
    await inspeccionesApi.registrarResultado(
      insp.idInspeccion,
      {
        respuestas: insp.listaVerificacion.map((it) => ({ idItem: it.idItem, respuesta: 'SI' as const })),
        hallazgos: [{ descripcion: 'Falta señalización en escalera', severidad: 'Leve', plazoDias: 5 }],
        conclusion: 'ConObservaciones',
      },
      [pdf('acta.pdf')],
    );
    expect((await expedientesApi.obtener(id)).estado).toBe('Observado');

    // Subsanación del hallazgo y verificación por el inspector (CUS-14)
    await login('titular2@demo.pe');
    const hallazgo = (await expedientesApi.obtener(id)).observaciones.find((o) => o.origen === 'Inspeccion')!;
    await observacionesApi.subsanar(hallazgo.idObservacion, 'Se instaló la señalización', [new File(['img'], 'foto.jpg')]);
    await login('inspector@salud.gob.pe');
    await observacionesApi.verificar(hallazgo.idObservacion, { resultado: 'Levantada', comentario: 'Verificado en fotos' });

    // CUS-15 Informe técnico
    await login('evaluador@salud.gob.pe');
    exp = await expedientesApi.informeTecnico(id, {
      conclusion: 'Favorable', resumen: 'Cumple requisitos documentales y de infraestructura tras la subsanación.',
    });
    expect(exp.estado).toBe('EnDecision');

    // CUS-16 Decisión
    await login('autoridad@salud.gob.pe');
    exp = await expedientesApi.decidir(
      id,
      { resultado: 'Aprobado', fundamento: 'Informe favorable', numeroResolucion: 'RD-001-2026', serviciosAutorizados: ['Medicina general'] },
      pdf('resolucion.pdf'),
    );
    expect(exp.estado).toBe('Aprobado');
    expect(exp.historial.map((h) => h.estadoNuevo)).toEqual([
      'Registrado', 'EnRevisionAdmisibilidad', 'Admitido', 'EnEvaluacion', 'Observado', 'Subsanado',
      'InspeccionProgramada', 'Inspeccionado', 'Observado', 'Subsanado', 'EnDecision', 'Aprobado',
    ]);

    // RF-32 y CUS-21: la consulta pública muestra solo datos públicos
    const aut = (await autorizacionesApi.listar()).find((a) => a.idEstablecimiento === est.idEstablecimiento)!;
    expect(aut.estado).toBe('Vigente');
    tokenStore.clear();
    const pub = await publicoApi.buscar({ numeroAutorizacion: aut.numeroAutorizacion });
    expect(pub).toHaveLength(1);
    expect(pub[0].serviciosAutorizados).toEqual(['Medicina general']);
    expect(Object.keys(pub[0])).not.toContain('rucTitular');
    expect(JSON.stringify(pub)).not.toMatch(/López|45678912|señalización/);

    // CUS-22 y CUS-23
    await login('admin@salud.gob.pe');
    const bit = await bitacoraApi.buscar({ accion: 'CAMBIAR_ESTADO' });
    expect(bit.total).toBeGreaterThanOrEqual(11);
    const porEstado = await reportesApi.porEstado();
    expect(porEstado.find((r) => r.clave === 'Aprobado')?.cantidad).toBe(1);
  });
});

describe('Reglas de bloqueo', () => {
  it('RF-30: no permite aprobar con un requisito obligatorio no conforme', async () => {
    await login('titular@demo.pe');
    const [est] = await establecimientosApi.mios();
    const reqs = await catalogosApi.requisitos(est.idTipoEst, 1);
    const { documentos, archivos } = metas(reqs);
    // La categoría I-3 admite una sola sede: si no se puede agregar otra, se usa la existente
    const sede =await establecimientosApi.agregarSede(est.idEstablecimiento, {
      nombre: 'Sede 2', direccion: 'Calle 1', departamento: 'Lima', provincia: 'Lima', distrito: 'Lince', ubigeo: '150116',
    }).catch(() => est.sedes[0]);
    const { idSolicitud: id } = await expedientesApi.registrar(
      { idEstablecimiento: est.idEstablecimiento, idSede: sede.idSede, idTipoSolicitud: 1, documentos }, archivos,
    );
    await login('mesa@salud.gob.pe');
    await expedientesApi.recibir(id);
    await expedientesApi.admisibilidad(id, { resultado: 'Admitido', motivo: 'ok' });
    let exp = await expedientesApi.asignar(id, 5);
    await login('evaluador@salud.gob.pe');
    const doc = exp.documentos[0];
    exp = await expedientesApi.evaluarDocumentos(id, {
      documentos: [{ idDocumento: doc.idDocumento, conforme: false }],
      observaciones: [{ descripcion: 'Documento ilegible', severidad: 'Grave', plazoDias: 5 }],
    });
    // Subsana sin reemplazar el documento: el requisito sigue no conforme
    await login('titular@demo.pe');
    await observacionesApi.subsanar(exp.observaciones[0].idObservacion, 'Adjunto aclaración', [pdf('aclaracion.pdf')]);
    await login('evaluador@salud.gob.pe');
    await observacionesApi.verificar(exp.observaciones[0].idObservacion, { resultado: 'Levantada', comentario: 'ok' });
    const insp = await expedientesApi.programarInspeccion(id, { idSede: sede.idSede, fechaProgramada: manana(), idInspectores: [6], tipoInspeccion: 'Inicial' });
    await login('inspector@salud.gob.pe');
    await inspeccionesApi.registrarResultado(
      insp.idInspeccion,
      { respuestas: insp.listaVerificacion.map((i) => ({ idItem: i.idItem, respuesta: 'SI' as const })), hallazgos: [], conclusion: 'Conforme' },
      [pdf('acta.pdf')],
    );
    await login('evaluador@salud.gob.pe');
    await expedientesApi.informeTecnico(id, { conclusion: 'Favorable', resumen: 'Inspección conforme sin hallazgos relevantes.' });
    await login('autoridad@salud.gob.pe');
    const e = await esperarError(
      expedientesApi.decidir(id, { resultado: 'Aprobado', fundamento: 'x', numeroResolucion: 'RD-9', serviciosAutorizados: ['Pediatría'] }, pdf('r.pdf')),
      409,
    );
    expect(e.message).toMatch(/requisitos obligatorios/);
    // Denegar sí está permitido
    const fin = await expedientesApi.decidir(id, { resultado: 'Denegado', fundamento: 'Documento no subsanado', numeroResolucion: 'RD-9', serviciosAutorizados: [] }, pdf('r.pdf'));
    expect(fin.estado).toBe('Denegado');
  });

  it('CUS-17: la renovación exige la autorización anterior (RF-12)', async () => {
    await login('titular@demo.pe');
    const [est] = await establecimientosApi.mios();
    const [aut] = await autorizacionesApi.mias();
    expect(aut.estado).toBe('PorVencer');
    const reqs = await catalogosApi.requisitos(est.idTipoEst, 2);
    expect(reqs.some((r) => r.nombreRequisito.includes('autorización sanitaria anterior'))).toBe(true);
    const { documentos, archivos } = metas(reqs);
    const base = { idEstablecimiento: est.idEstablecimiento, idSede: est.sedes[0].idSede, idTipoSolicitud: 2, documentos };
    await esperarError(expedientesApi.registrar(base, archivos), 400);
    const ok = await expedientesApi.registrar({ ...base, idAutorizacionAnterior: aut.idAutorizacion }, archivos);
    expect((await expedientesApi.obtener(ok.idSolicitud)).idAutorizacionAnterior).toBe(aut.idAutorizacion);
  });

  it('CUS-11 3a: inspección no realizada queda para reprogramar', async () => {
    await login('titular@demo.pe');
    const [est] = await establecimientosApi.mios();
    const [aut] = await autorizacionesApi.mias();
    const { documentos, archivos } = metas(await catalogosApi.requisitos(est.idTipoEst, 2));
    const { idSolicitud: id } = await expedientesApi.registrar(
      { idEstablecimiento: est.idEstablecimiento, idSede: est.sedes[0].idSede, idTipoSolicitud: 2, idAutorizacionAnterior: aut.idAutorizacion, documentos },
      archivos,
    );
    await login('mesa@salud.gob.pe');
    await expedientesApi.recibir(id);
    await expedientesApi.admisibilidad(id, { resultado: 'Admitido', motivo: 'ok' });
    await expedientesApi.asignar(id, 5);
    await login('evaluador@salud.gob.pe');
    const insp = await expedientesApi.programarInspeccion(id, { idSede: est.sedes[0].idSede, fechaProgramada: manana(), idInspectores: [6, 7], tipoInspeccion: 'Inicial' });
    await login('inspector2@salud.gob.pe');
    const nr = await inspeccionesApi.noRealizada(insp.idInspeccion, 'Local cerrado');
    expect(nr.estado).toBe('NoRealizada');
    await login('evaluador@salud.gob.pe');
    const rep = await inspeccionesApi.reprogramar(insp.idInspeccion, { fechaProgramada: manana(), motivo: 'Local cerrado en primera visita' });
    expect(rep.estado).toBe('Reprogramada');
  });
});
