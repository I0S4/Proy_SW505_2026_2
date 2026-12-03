/**
 * Patrón Observer (Observador).
 *
 * Un sujeto avisa a todos sus observadores cuando ocurre un evento, sin conocerlos.
 * Se usa para los eventos de sesión: la capa HTTP detecta que el token venció (401)
 * y el AuthProvider, suscrito, cierra la sesión. Así la capa de datos no depende de React.
 */
export type Observador<E> = (evento: E) => void;

export class Sujeto<E> {
  private readonly observadores = new Set<Observador<E>>();

  /** Suscribe un observador y devuelve la función para cancelar la suscripción. */
  suscribir(o: Observador<E>): () => void {
    this.observadores.add(o);
    return () => {
      this.observadores.delete(o);
    };
  }

  notificar(evento: E): void {
    // Se copia: un observador puede desuscribirse mientras se notifica.
    for (const o of [...this.observadores]) o(evento);
  }

  get cantidad(): number {
    return this.observadores.size;
  }
}
