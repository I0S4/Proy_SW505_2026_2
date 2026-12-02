import type { EventoLineaTiempo } from '../api/types';
import { fechaHora } from '../domain/formato';
import { Vacio } from './ui';

/** RF-35: línea de tiempo de un expediente o establecimiento. */
export function LineaTiempo({ eventos }: { eventos: EventoLineaTiempo[] }) {
  if (!eventos.length) return <Vacio>Sin eventos registrados.</Vacio>;
  return (
    <ol className="timeline">
      {eventos.map((e, i) => (
        <li key={`${e.fecha}-${i}`} className={`t-${e.tipo}`}>
          <div className="tt">{e.titulo}</div>
          <div className="tm">
            {fechaHora(e.fecha)}
            {e.usuario && ` · ${e.usuario}`}
          </div>
          {e.detalle && <div>{e.detalle}</div>}
        </li>
      ))}
    </ol>
  );
}
