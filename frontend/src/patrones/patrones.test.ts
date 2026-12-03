// Pruebas de los patrones de diseño del frontend (Integrante 1).
import { describe, expect, it, vi } from 'vitest';
import { eventosSesion, http, SesionToken, tokenStore, TransporteSimulado, usarTransporte, type Peticion, type Transporte } from '../api/client';
import type { ExpedienteDetalle } from '../api/types';
import { accionesDisponibles, FabricaEstadosUI, ORDEN_ESTADOS } from '../domain/estados';
import { validarRegistro } from '../pages/RegistroPage';
import { ConstructorMultipart } from './constructorMultipart';
import { Sujeto } from './observador';

describe('Observer', () => {
  it('notifica a todos los suscritos y deja de avisar al que se desuscribe', () => {
    const s = new Sujeto<string>();
    const a = vi.fn();
    const b = vi.fn();
    const quitarA = s.suscribir(a);
    s.suscribir(b);
    s.notificar('uno');
    quitarA();
    s.notificar('dos');
    expect(a.mock.calls).toEqual([['uno']]);
    expect(b.mock.calls).toEqual([['uno'], ['dos']]);
    expect(s.cantidad).toBe(1);
  });
});

describe('Builder', () => {
  it('arma el multipart del contrato con "datos" y "archivos" en orden', () => {
    const f1 = new File(['a'], 'a.pdf');
    const f2 = new File(['b'], 'b.jpg');
    const form = new ConstructorMultipart().datos({ x: 1 }).archivo(f1).archivo(null).archivos([f2]).construir();
    expect(form.get('datos')).toBe('{"x":1}');
    expect((form.getAll('archivos') as File[]).map((f) => f.name)).toEqual(['a.pdf', 'b.jpg']);
  });

  it('exige el campo datos', () => {
    expect(() => new ConstructorMultipart().archivo(new File(['a'], 'a.pdf')).construir()).toThrow(/datos/);
  });
});

describe('Singleton', () => {
  it('siempre devuelve la misma instancia del token de sesión', () => {
    expect(SesionToken.get()).toBe(SesionToken.get());
    tokenStore.set('t-1');
    expect(SesionToken.get().token).toBe('t-1');
    tokenStore.clear();
    expect(tokenStore.get()).toBeNull();
  });
});

describe('Strategy + Adapter (transporte)', () => {
  it('las peticiones viajan por la estrategia elegida, con el token y la query', async () => {
    const recibidas: Peticion[] = [];
    const espia: Transporte = { enviar: async (p) => (recibidas.push(p), { status: 200, data: { ok: true } }) };
    usarTransporte(espia);
    tokenStore.set('abc');
    expect(await http.get('/catalogos/requisitos', { idTipoEst: 1, vacio: '' })).toEqual({ ok: true });
    expect(recibidas[0]).toMatchObject({ metodo: 'GET', ruta: '/catalogos/requisitos', token: 'abc' });
    expect(recibidas[0].query.toString()).toBe('idTipoEst=1');
    tokenStore.clear();
  });

  it('el adaptador convierte la API simulada en un transporte y un 401 avisa a los observadores', async () => {
    usarTransporte(new TransporteSimulado(async () => ({ status: 401, data: { detail: 'Sesión vencida' } })));
    const aviso = vi.fn();
    const quitar = eventosSesion.suscribir(aviso);
    await expect(http.get('/auth/me')).rejects.toMatchObject({ status: 401, message: 'Sesión vencida' });
    expect(aviso).toHaveBeenCalledWith('expirada');
    quitar();
  });
});

describe('State + Factory/Flyweight (estados del expediente)', () => {
  it('hay un único objeto por cada estado y solo Aprobado/Denegado son finales', () => {
    for (const e of ORDEN_ESTADOS) expect(FabricaEstadosUI.obtener(e)).toBe(FabricaEstadosUI.obtener(e));
    expect(FabricaEstadosUI.todos().filter((e) => e.esFinal).map((e) => e.codigo)).toEqual(['Aprobado', 'Denegado']);
    expect(FabricaEstadosUI.obtener('EnDecision').etiqueta).toBe('En decisión');
  });

  it('cada estado decide sus acciones (Template Method agrega la verificación)', () => {
    const exp = {
      estado: 'Subsanado', idEvaluador: 5, documentos: [], requisitos: [], historial: [],
      inspecciones: [{ estado: 'Realizada' }],
      observaciones: [{ idObservacion: 'OBS-1', origen: 'Inspeccion', estado: 'Subsanada' }],
    } as unknown as ExpedienteDetalle;
    // Con una subsanación por verificar: el evaluador solo puede verificar (no hay informe con observaciones abiertas)
    expect(accionesDisponibles(exp, ['Evaluador'], 5)).toEqual(['verificarSubsanacion']);
    // El inspector también verifica porque el hallazgo es de inspección
    expect(accionesDisponibles(exp, ['Inspector'], 9)).toEqual(['verificarSubsanacion']);
    // Ya levantada: informe técnico o nueva inspección
    const levantada = { ...exp, observaciones: [{ ...exp.observaciones[0], estado: 'Levantada' }] } as ExpedienteDetalle;
    expect(accionesDisponibles(levantada, ['Evaluador'], 5)).toEqual(['programarInspeccion', 'informeTecnico']);
  });
});

describe('Registro de cuenta (validación)', () => {
  it('pide nombre, correo válido, contraseña segura y que coincidan', () => {
    expect(validarRegistro({ nombre: '', email: 'x', password: 'corta', confirmacion: 'otra' })).toEqual({
      nombre: expect.any(String),
      email: expect.any(String),
      password: expect.any(String),
      confirmacion: 'Las contraseñas no coinciden.',
    });
    expect(validarRegistro({ nombre: 'Ana', email: 'ana@correo.pe', password: 'Clave123!', confirmacion: 'Clave123!' })).toEqual({});
  });
});
