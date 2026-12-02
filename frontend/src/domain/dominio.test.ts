import { describe, expect, it } from 'vitest';
import type { ExpedienteDetalle } from '../api/types';
import { accionesDisponibles } from './estados';
import { menuPara, tieneRol } from './roles';
import { requisitosFaltantes, validarArchivo, validarDni, validarRuc, validarPassword } from './validacion';

describe('validarRuc', () => {
  it('acepta RUC con dígito verificador correcto', () => {
    expect(validarRuc('20100047218')).toBeNull();
    expect(validarRuc('20512345671')).toBeNull();
  });
  it('rechaza longitud, prefijo o dígito verificador incorrectos', () => {
    expect(validarRuc('2010004721')).toMatch(/11 dígitos/);
    expect(validarRuc('30100047218')).toMatch(/empezar/);
    expect(validarRuc('20100047219')).toMatch(/verificador/);
  });
});

describe('validaciones simples', () => {
  it('DNI de 8 dígitos', () => {
    expect(validarDni('12345678')).toBeNull();
    expect(validarDni('1234567')).not.toBeNull();
  });
  it('contraseña con mayúscula, minúscula, número y símbolo', () => {
    expect(validarPassword('Demo123!')).toBeNull();
    expect(validarPassword('demo1234')).not.toBeNull();
  });
});

describe('validarArchivo (RNF-12, RNF-13)', () => {
  it('rechaza formatos que no están en el catálogo', () => {
    expect(validarArchivo({ name: 'plano.docx', size: 100 }, ['pdf'])).toMatch(/no permitido/);
  });
  it('rechaza archivos de más de 10 MB', () => {
    expect(validarArchivo({ name: 'plano.pdf', size: 11 * 1024 * 1024 }, ['pdf'], 10)).toMatch(/10 MB/);
  });
  it('acepta un PDF válido sin importar mayúsculas en la extensión', () => {
    expect(validarArchivo({ name: 'PLANO.PDF', size: 2048 }, ['pdf'])).toBeNull();
  });
});

describe('requisitosFaltantes (RF-08, CUS-06 4a)', () => {
  const reqs = [
    { idRequisito: 1, obligatorio: true },
    { idRequisito: 2, obligatorio: true },
    { idRequisito: 3, obligatorio: false },
  ];
  it('lista solo los obligatorios sin adjunto', () => {
    expect(requisitosFaltantes(reqs, new Map([[1, 'x']])).map((r) => r.idRequisito)).toEqual([2]);
  });
  it('no exige los opcionales', () => {
    expect(requisitosFaltantes(reqs, { 1: 'x', 2: 'y' })).toEqual([]);
  });
});

describe('roles y menú (RNF-04)', () => {
  it('el titular no ve la bandeja interna ni la administración', () => {
    const rutas = menuPara(['Titular']).map((m) => m.ruta);
    expect(rutas).toContain('/solicitudes/nueva');
    expect(rutas).not.toContain('/bandeja');
    expect(rutas).not.toContain('/admin/bitacora');
  });
  it('tieneRol funciona con varios roles', () => {
    expect(tieneRol(['Evaluador', 'Inspector'], ['Inspector'])).toBe(true);
    expect(tieneRol(undefined, ['Inspector'])).toBe(false);
  });
});

describe('accionesDisponibles', () => {
  const base: ExpedienteDetalle = {
    idSolicitud: 1, numeroExpediente: 'EXP-1', tipoSolicitud: 'Autorización inicial', establecimiento: 'X', sede: 'S',
    estado: 'Registrado', fechaPresentacion: '2026-11-01', idEstablecimiento: 1, idSede: 1, idTipoSolicitud: 1,
    codigoTipoSolicitud: 'INICIAL', nombreTipoEstablecimiento: 'Clínica', titular: 'T', versionCatalogo: 1, idEvaluador: 5,
    documentos: [], requisitos: [], observaciones: [], inspecciones: [], historial: [],
  };
  it('mesa de partes recibe un expediente registrado', () => {
    expect(accionesDisponibles(base, ['MesaPartes'])).toEqual(['recibir']);
  });
  it('solo el evaluador asignado evalúa', () => {
    const exp = { ...base, estado: 'EnEvaluacion' as const };
    expect(accionesDisponibles(exp, ['Evaluador'], 5)).toContain('evaluarDocumentos');
    expect(accionesDisponibles(exp, ['Evaluador'], 9)).toEqual([]);
  });
  it('el titular subsana solo si el expediente está observado', () => {
    const obs = {
      idObservacion: 'OBS-1', origen: 'Documental' as const, descripcion: 'd', severidad: 'Leve' as const, plazoDias: 10,
      fechaRegistro: '', fechaLimite: '', estado: 'Pendiente' as const,
    };
    expect(accionesDisponibles({ ...base, estado: 'Observado', observaciones: [obs] }, ['Titular'])).toEqual(['subsanar']);
    expect(accionesDisponibles({ ...base, estado: 'EnEvaluacion', observaciones: [obs] }, ['Titular'])).toEqual([]);
  });
  it('la autoridad decide solo en estado En decisión', () => {
    expect(accionesDisponibles({ ...base, estado: 'EnDecision' }, ['Autoridad'])).toEqual(['decidir']);
    expect(accionesDisponibles({ ...base, estado: 'Inspeccionado' }, ['Autoridad'])).toEqual([]);
  });
});
