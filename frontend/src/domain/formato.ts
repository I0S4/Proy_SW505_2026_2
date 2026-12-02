const fmtFecha = new Intl.DateTimeFormat('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Lima' });
const fmtFechaHora = new Intl.DateTimeFormat('es-PE', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'America/Lima',
});

function parse(iso: string): Date | null {
  // Una fecha sin hora (yyyy-mm-dd) se interpreta a mediodía para no cambiar de día por zona horaria.
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00` : iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function fecha(iso?: string | null): string {
  if (!iso) return '—';
  const d = parse(iso);
  return d ? fmtFecha.format(d) : '—';
}

export function fechaHora(iso?: string | null): string {
  if (!iso) return '—';
  const d = parse(iso);
  return d ? fmtFechaHora.format(d) : '—';
}

export function tamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function diasRestantesTexto(dias?: number | null): string {
  if (dias === undefined || dias === null) return '—';
  if (dias < 0) return `Vencido hace ${-dias} d`;
  if (dias === 0) return 'Vence hoy';
  return `${dias} d`;
}

/** yyyy-mm-dd de hoy en hora de Lima, para inputs type=date */
export function hoyIso(): string {
  return new Date(Date.now() - 5 * 3600_000).toISOString().slice(0, 10);
}
