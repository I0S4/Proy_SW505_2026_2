import type {
  EstadoAutorizacion,
  EstadoExpediente,
  EstadoInspeccion,
  EstadoObservacion,
  ExpedienteDetalle,
  Observacion,
  Rol,
} from '../api/types';

/** Etiquetas de los 11 estados del expediente (Casos de uso del negocio, sección 6). */
export const ETIQUETA_ESTADO: Record<EstadoExpediente, string> = {
  Registrado: 'Registrado',
  EnRevisionAdmisibilidad: 'En revisión de admisibilidad',
  Admitido: 'Admitido',
  EnEvaluacion: 'En evaluación',
  Observado: 'Observado',
  Subsanado: 'Subsanado',
  InspeccionProgramada: 'Inspección programada',
  Inspeccionado: 'Inspeccionado',
  EnDecision: 'En decisión',
  Aprobado: 'Aprobado',
  Denegado: 'Denegado',
};

export const ORDEN_ESTADOS = Object.keys(ETIQUETA_ESTADO) as EstadoExpediente[];

export type Tono = 'neutral' | 'info' | 'warn' | 'ok' | 'error';

export const TONO_ESTADO: Record<EstadoExpediente, Tono> = {
  Registrado: 'neutral',
  EnRevisionAdmisibilidad: 'info',
  Admitido: 'info',
  EnEvaluacion: 'info',
  Observado: 'warn',
  Subsanado: 'info',
  InspeccionProgramada: 'info',
  Inspeccionado: 'info',
  EnDecision: 'info',
  Aprobado: 'ok',
  Denegado: 'error',
};

export const ETIQUETA_AUTORIZACION: Record<EstadoAutorizacion | 'SinAutorizacion', string> = {
  Vigente: 'Vigente',
  PorVencer: 'Por vencer',
  Vencida: 'Vencida',
  SinEfecto: 'Sin efecto',
  SinAutorizacion: 'Sin autorización',
};

export const TONO_AUTORIZACION: Record<EstadoAutorizacion | 'SinAutorizacion', Tono> = {
  Vigente: 'ok',
  PorVencer: 'warn',
  Vencida: 'error',
  SinEfecto: 'neutral',
  SinAutorizacion: 'neutral',
};

export const ETIQUETA_INSPECCION: Record<EstadoInspeccion, string> = {
  Programada: 'Programada',
  Reprogramada: 'Reprogramada',
  Realizada: 'Realizada',
  NoRealizada: 'No realizada',
  Cancelada: 'Cancelada',
};

export const ETIQUETA_OBSERVACION: Record<EstadoObservacion, string> = {
  Pendiente: 'Pendiente',
  Subsanada: 'Subsanada (por verificar)',
  Levantada: 'Levantada',
  NoLevantada: 'No levantada',
};

export const TONO_OBSERVACION: Record<EstadoObservacion, Tono> = {
  Pendiente: 'warn',
  Subsanada: 'info',
  Levantada: 'ok',
  NoLevantada: 'error',
};

export const esEstadoFinal = (e: EstadoExpediente) => FabricaEstadosUI.obtener(e).esFinal;

/** Acciones de la pantalla de expediente. El servidor vuelve a validar cada una (RF-10). */
export type Accion =
  | 'recibir'
  | 'admisibilidad'
  | 'asignar'
  | 'evaluarDocumentos'
  | 'programarInspeccion'
  | 'verificarSubsanacion'
  | 'informeTecnico'
  | 'decidir'
  | 'subsanar';

export function observacionesAbiertas(exp: Pick<ExpedienteDetalle, 'observaciones'>) {
  return exp.observaciones.filter((o) => o.estado === 'Pendiente' || o.estado === 'NoLevantada' || o.estado === 'Subsanada');
}

// ===========================================================================
// Patrón State (Estado): cada estado del expediente es un objeto que sabe qué
// acciones ofrece a cada rol. Es el espejo del Dominio/Estados del backend:
// si el backend agrega un estado, aquí se agrega su clase y nada más cambia.
// La API vuelve a validar cada operación (RF-10); esto solo decide qué botones mostrar.
// ===========================================================================

/** Hechos del expediente y del usuario que los estados necesitan para decidir. */
export interface ContextoAcciones {
  exp: ExpedienteDetalle;
  es: (rol: Rol) => boolean;
  /** Es el evaluador asignado (o no se conoce el usuario, p. ej. en pruebas) */
  evaluadorAsignado: boolean;
  pendientesTitular: boolean;
  hayAbiertas: boolean;
  inspeccionActiva: boolean;
  inspeccionRealizada: boolean;
  subsanadasPorVerificar: Observacion[];
}

export interface EstadoExpedienteUI {
  readonly codigo: EstadoExpediente;
  readonly etiqueta: string;
  readonly tono: Tono;
  readonly esFinal: boolean;
  acciones(ctx: ContextoAcciones): Accion[];
}

/**
 * Patrón Template Method: acciones() fija el algoritmo (acciones propias del estado +
 * verificación de subsanaciones, común a todos) y cada subclase define solo propias().
 */
abstract class EstadoBaseUI implements EstadoExpedienteUI {
  readonly esFinal: boolean = false;
  constructor(
    readonly codigo: EstadoExpediente,
    readonly tono: Tono,
  ) {}

  get etiqueta() {
    return ETIQUETA_ESTADO[this.codigo];
  }

  acciones(ctx: ContextoAcciones): Accion[] {
    return [...new Set([...this.propias(ctx), ...this.verificacion(ctx)])];
  }

  protected propias(_ctx: ContextoAcciones): Accion[] {
    return [];
  }

  /** CUS-14: el evaluador asignado, o el inspector si el hallazgo es de inspección, verifica subsanaciones. */
  private verificacion(ctx: ContextoAcciones): Accion[] {
    const hay = ctx.subsanadasPorVerificar;
    if (!hay.length) return [];
    if (ctx.es('Evaluador') && ctx.evaluadorAsignado) return ['verificarSubsanacion'];
    if (ctx.es('Inspector') && hay.some((o) => o.origen === 'Inspeccion')) return ['verificarSubsanacion'];
    return [];
  }

  /** Programar inspección e informe técnico se repiten en varios estados del evaluador. */
  protected accionesEvaluador(ctx: ContextoAcciones, { evaluar = false, programar = false, informe = false }): Accion[] {
    if (!ctx.es('Evaluador') || !ctx.evaluadorAsignado) return [];
    const a: Accion[] = [];
    if (evaluar) a.push('evaluarDocumentos');
    if (programar && !ctx.hayAbiertas && !ctx.inspeccionActiva) a.push('programarInspeccion');
    if (informe && ctx.inspeccionRealizada && !ctx.hayAbiertas) a.push('informeTecnico');
    return a;
  }
}

class Registrado extends EstadoBaseUI {
  constructor() { super('Registrado', 'neutral'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return ctx.es('MesaPartes') ? ['recibir'] : []; }
}
class EnRevisionAdmisibilidad extends EstadoBaseUI {
  constructor() { super('EnRevisionAdmisibilidad', 'info'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return ctx.es('MesaPartes') ? ['admisibilidad'] : []; }
}
class Admitido extends EstadoBaseUI {
  constructor() { super('Admitido', 'info'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return ctx.es('MesaPartes') ? ['asignar'] : []; }
}
class EnEvaluacion extends EstadoBaseUI {
  constructor() { super('EnEvaluacion', 'info'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return this.accionesEvaluador(ctx, { evaluar: true, programar: true }); }
}
class Observado extends EstadoBaseUI {
  constructor() { super('Observado', 'warn'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return ctx.es('Titular') && ctx.pendientesTitular ? ['subsanar'] : []; }
}
class Subsanado extends EstadoBaseUI {
  constructor() { super('Subsanado', 'info'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return this.accionesEvaluador(ctx, { programar: true, informe: true }); }
}
class InspeccionProgramada extends EstadoBaseUI {
  constructor() { super('InspeccionProgramada', 'info'); }
}
class Inspeccionado extends EstadoBaseUI {
  constructor() { super('Inspeccionado', 'info'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return this.accionesEvaluador(ctx, { programar: true, informe: true }); }
}
class EnDecision extends EstadoBaseUI {
  constructor() { super('EnDecision', 'info'); }
  protected propias(ctx: ContextoAcciones): Accion[] { return ctx.es('Autoridad') ? ['decidir'] : []; }
}
class Cerrado extends EstadoBaseUI {
  override readonly esFinal = true;
}

/**
 * Patrón Factory + Flyweight: un único objeto por estado (no guardan datos),
 * igual que FabricaEstados del backend.
 */
export const FabricaEstadosUI = (() => {
  const estados: EstadoExpedienteUI[] = [
    new Registrado(), new EnRevisionAdmisibilidad(), new Admitido(), new EnEvaluacion(), new Observado(), new Subsanado(),
    new InspeccionProgramada(), new Inspeccionado(), new EnDecision(), new Cerrado('Aprobado', 'ok'), new Cerrado('Denegado', 'error'),
  ];
  const porCodigo = new Map(estados.map((e) => [e.codigo, e]));
  return {
    obtener(codigo: EstadoExpediente): EstadoExpedienteUI {
      const e = porCodigo.get(codigo);
      if (!e) throw new Error(`Estado desconocido: ${codigo}`);
      return e;
    },
    todos: () => [...estados],
  };
})();

/**
 * Qué acciones puede ver un rol en un expediente según su estado (CUN-01 / CUN-02).
 * Delega en el objeto del estado actual (patrón State).
 */
export function accionesDisponibles(exp: ExpedienteDetalle, roles: readonly Rol[], idUsuario?: number): Accion[] {
  const ctx: ContextoAcciones = {
    exp,
    es: (r) => roles.includes(r),
    evaluadorAsignado: idUsuario === undefined || (exp.idEvaluador != null && exp.idEvaluador === idUsuario),
    pendientesTitular: exp.observaciones.some((o) => o.estado === 'Pendiente' || o.estado === 'NoLevantada'),
    hayAbiertas: observacionesAbiertas(exp).length > 0,
    inspeccionActiva: exp.inspecciones.some((i) => i.estado === 'Programada' || i.estado === 'Reprogramada'),
    inspeccionRealizada: exp.inspecciones.some((i) => i.estado === 'Realizada'),
    subsanadasPorVerificar: exp.observaciones.filter((o) => o.estado === 'Subsanada'),
  };
  return FabricaEstadosUI.obtener(exp.estado).acciones(ctx);
}
