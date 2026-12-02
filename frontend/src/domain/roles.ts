import type { Rol } from '../api/types';

export const ROLES: Rol[] = ['Titular', 'MesaPartes', 'Evaluador', 'Inspector', 'Autoridad', 'Administrador'];

export const ETIQUETA_ROL: Record<Rol, string> = {
  Titular: 'Titular',
  MesaPartes: 'Mesa de partes',
  Evaluador: 'Evaluador sanitario',
  Inspector: 'Inspector',
  Autoridad: 'Autoridad decisora',
  Administrador: 'Administrador',
};

export interface ItemMenu {
  ruta: string;
  etiqueta: string;
  roles: Rol[];
  /** Caso de uso que implementa la pantalla */
  cus: string;
}

/** Menú lateral. Cada pantalla solo aparece para los roles autorizados (RNF-04). */
export const MENU: ItemMenu[] = [
  { ruta: '/inicio', etiqueta: 'Inicio', roles: ROLES, cus: '' },
  { ruta: '/titular', etiqueta: 'Mis datos de titular', roles: ['Titular'], cus: 'CUS-03' },
  { ruta: '/establecimientos/mios', etiqueta: 'Mis establecimientos', roles: ['Titular'], cus: 'CUS-04' },
  { ruta: '/solicitudes/nueva', etiqueta: 'Nueva solicitud', roles: ['Titular'], cus: 'CUS-06' },
  { ruta: '/solicitudes', etiqueta: 'Mis solicitudes', roles: ['Titular'], cus: 'CUS-19' },
  { ruta: '/autorizaciones/mias', etiqueta: 'Mis autorizaciones', roles: ['Titular'], cus: 'CUS-17' },
  { ruta: '/bandeja', etiqueta: 'Bandeja de expedientes', roles: ['MesaPartes', 'Evaluador', 'Autoridad'], cus: 'CUS-20' },
  { ruta: '/inspecciones', etiqueta: 'Mis inspecciones', roles: ['Inspector'], cus: 'CUS-11' },
  { ruta: '/establecimientos', etiqueta: 'Establecimientos', roles: ['MesaPartes', 'Evaluador', 'Autoridad', 'Administrador'], cus: 'RF-06' },
  { ruta: '/autorizaciones', etiqueta: 'Autorizaciones', roles: ['Autoridad', 'Administrador', 'Evaluador'], cus: 'RF-32' },
  { ruta: '/reportes', etiqueta: 'Reportes', roles: ['Autoridad', 'Administrador'], cus: 'CUS-23' },
  { ruta: '/admin/usuarios', etiqueta: 'Usuarios y roles', roles: ['Administrador'], cus: 'CUS-02' },
  { ruta: '/admin/catalogo', etiqueta: 'Catálogo de requisitos', roles: ['Administrador'], cus: 'CUS-05' },
  { ruta: '/admin/bitacora', etiqueta: 'Bitácora de auditoría', roles: ['Administrador'], cus: 'CUS-22' },
];

export function tieneRol(roles: readonly Rol[] | undefined, permitidos: readonly Rol[]): boolean {
  if (!roles) return false;
  return roles.some((r) => permitidos.includes(r));
}

export function menuPara(roles: readonly Rol[]): ItemMenu[] {
  return MENU.filter((m) => tieneRol(roles, m.roles));
}
