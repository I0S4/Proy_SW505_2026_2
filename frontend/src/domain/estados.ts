import type {
  EstadoAutorizacion,
  EstadoExpediente,
  EstadoInspeccion,
  EstadoObservacion,
  ExpedienteDetalle,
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

export const esEstadoFinal = (e: EstadoExpediente) => e === 'Aprobado' || e === 'Denegado';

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

/**
 * Qué acciones puede ver un rol en un expediente según su estado.
 * Refleja el flujo de CUN-01 / CUN-02; sirve para mostrar u ocultar botones.
 */
export function accionesDisponibles(exp: ExpedienteDetalle, roles: readonly Rol[], idUsuario?: number): Accion[] {
  const a: Accion[] = [];
  const es = (r: Rol) => roles.includes(r);
  const asignadoAMi = exp.idEvaluador != null && exp.idEvaluador === idUsuario;
  const pendientesTitular = exp.observaciones.some((o) => o.estado === 'Pendiente' || o.estado === 'NoLevantada');
  const porVerificar = exp.observaciones.some((o) => o.estado === 'Subsanada');
  const abiertas = observacionesAbiertas(exp).length > 0;
  const inspeccionActiva = exp.inspecciones.some((i) => i.estado === 'Programada' || i.estado === 'Reprogramada');

  if (es('MesaPartes')) {
    if (exp.estado === 'Registrado') a.push('recibir');
    if (exp.estado === 'EnRevisionAdmisibilidad') a.push('admisibilidad');
    if (exp.estado === 'Admitido') a.push('asignar');
  }
  if (es('Evaluador') && (asignadoAMi || idUsuario === undefined)) {
    if (exp.estado === 'EnEvaluacion') a.push('evaluarDocumentos');
    if (['EnEvaluacion', 'Subsanado', 'Inspeccionado'].includes(exp.estado) && !abiertas && !inspeccionActiva) {
      a.push('programarInspeccion');
    }
    if (porVerificar) a.push('verificarSubsanacion');
    const inspeccionRealizada = exp.inspecciones.some((i) => i.estado === 'Realizada');
    if (['Inspeccionado', 'Subsanado'].includes(exp.estado) && inspeccionRealizada && !abiertas) {
      a.push('informeTecnico');
    }
  }
  if (es('Inspector') && porVerificar && exp.observaciones.some((o) => o.estado === 'Subsanada' && o.origen === 'Inspeccion')) {
    a.push('verificarSubsanacion');
  }
  if (es('Autoridad') && exp.estado === 'EnDecision') a.push('decidir');
  if (es('Titular') && exp.estado === 'Observado' && pendientesTitular) a.push('subsanar');
  return [...new Set(a)];
}
