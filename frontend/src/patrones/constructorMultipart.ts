/**
 * Patrón Builder (Constructor).
 *
 * Arma paso a paso el cuerpo multipart/form-data del contrato de la API:
 * un campo "datos" con el JSON y uno o más campos "archivos", en el mismo orden que sus metadatos.
 * Evita repetir esa convención en cada servicio y valida que no se olvide "datos".
 *
 *   new ConstructorMultipart().datos({ comentario }).archivos(evidencias).construir()
 */
export class ConstructorMultipart {
  private json: string | null = null;
  private readonly ficheros: File[] = [];

  datos(valor: unknown): this {
    this.json = JSON.stringify(valor);
    return this;
  }

  archivo(f: File | null | undefined): this {
    if (f) this.ficheros.push(f);
    return this;
  }

  archivos(fs: readonly File[]): this {
    fs.forEach((f) => this.archivo(f));
    return this;
  }

  construir(): FormData {
    if (this.json === null) throw new Error('El cuerpo multipart necesita el campo "datos".');
    const form = new FormData();
    form.append('datos', this.json);
    for (const f of this.ficheros) form.append('archivos', f, f.name);
    return form;
  }
}
