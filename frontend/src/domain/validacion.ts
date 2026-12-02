// Validaciones de entrada en el cliente. La API las repite: el cliente solo
// evita viajes innecesarios y da mensajes claros (RNF-23).

const MB = 1024 * 1024;

export const MAX_FILE_MB = Number(import.meta.env?.VITE_MAX_FILE_MB ?? 10) || 10;

/** RUC peruano: 11 dígitos, prefijo válido y dígito verificador (módulo 11). */
export function validarRuc(ruc: string): string | null {
  if (!/^\d{11}$/.test(ruc)) return 'El RUC debe tener 11 dígitos.';
  if (!['10', '15', '16', '17', '20'].includes(ruc.slice(0, 2))) return 'El RUC debe empezar con 10, 15, 16, 17 o 20.';
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(ruc[i]), 0);
  let dv = 11 - (suma % 11);
  if (dv === 10) dv = 0;
  else if (dv === 11) dv = 1;
  if (dv !== Number(ruc[10])) return 'El RUC no es válido (dígito verificador incorrecto).';
  return null;
}

export function validarDni(dni: string): string | null {
  return /^\d{8}$/.test(dni) ? null : 'El DNI debe tener 8 dígitos.';
}

export function validarDocumento(tipo: 'DNI' | 'RUC' | 'CE', numero: string): string | null {
  if (tipo === 'DNI') return validarDni(numero);
  if (tipo === 'RUC') return validarRuc(numero);
  return /^[A-Za-z0-9]{8,12}$/.test(numero) ? null : 'El carné de extranjería debe tener entre 8 y 12 caracteres.';
}

export function validarEmail(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) ? null : 'Ingrese un correo electrónico válido.';
}

/** Código RENIPRESS (código único de IPRESS): 8 dígitos. El sistema no lo genera (RF-05). */
export function validarCodigoRenipress(codigo: string): string | null {
  return /^\d{8}$/.test(codigo) ? null : 'El código RENIPRESS debe tener 8 dígitos.';
}

export function validarUbigeo(ubigeo: string): string | null {
  return /^\d{6}$/.test(ubigeo) ? null : 'El ubigeo debe tener 6 dígitos.';
}

/** Contraseña para usuarios nuevos (alineada con la política de Identity). */
export function validarPassword(pw: string): string | null {
  if (pw.length < 8) return 'La contraseña debe tener al menos 8 caracteres.';
  if (!/[A-Z]/.test(pw) || !/[a-z]/.test(pw) || !/\d/.test(pw) || !/[^A-Za-z0-9]/.test(pw)) {
    return 'La contraseña debe incluir mayúscula, minúscula, número y símbolo.';
  }
  return null;
}

export function extension(nombre: string): string {
  const i = nombre.lastIndexOf('.');
  return i >= 0 ? nombre.slice(i + 1).toLowerCase() : '';
}

/** RNF-12 (tamaño) y RNF-13 (formatos del catálogo). */
export function validarArchivo(
  file: Pick<File, 'name' | 'size'>,
  formatos: readonly string[],
  maxMb: number = MAX_FILE_MB,
): string | null {
  const ext = extension(file.name);
  const permitidos = formatos.map((f) => f.toLowerCase());
  if (permitidos.length > 0 && !permitidos.includes(ext)) {
    return `Formato .${ext || '?'} no permitido. Formatos aceptados: ${permitidos.map((f) => '.' + f).join(', ')}.`;
  }
  if (file.size > maxMb * MB) return `El archivo supera el tamaño máximo de ${maxMb} MB.`;
  if (file.size === 0) return 'El archivo está vacío.';
  return null;
}

/** RF-08 / CUS-06 4a: devuelve los requisitos obligatorios sin archivo. */
export function requisitosFaltantes<R extends { idRequisito: number; obligatorio: boolean }>(
  requisitos: readonly R[],
  adjuntos: ReadonlyMap<number, unknown> | Record<number, unknown>,
): R[] {
  const tiene = (id: number) =>
    adjuntos instanceof Map ? adjuntos.get(id) != null : (adjuntos as Record<number, unknown>)[id] != null;
  return requisitos.filter((r) => r.obligatorio && !tiene(r.idRequisito));
}

export type Errores<K extends string> = Partial<Record<K, string>>;

export function requerido(valor: unknown, etiqueta: string): string | null {
  if (valor === undefined || valor === null) return `${etiqueta} es obligatorio.`;
  if (typeof valor === 'string' && valor.trim() === '') return `${etiqueta} es obligatorio.`;
  if (Array.isArray(valor) && valor.length === 0) return `${etiqueta} es obligatorio.`;
  return null;
}

/** Quita las claves sin error para saber si el formulario es válido. */
export function limpiarErrores<K extends string>(e: Record<K, string | null>): Errores<K> {
  const out: Errores<K> = {};
  for (const k of Object.keys(e) as K[]) if (e[k]) out[k] = e[k] as string;
  return out;
}
