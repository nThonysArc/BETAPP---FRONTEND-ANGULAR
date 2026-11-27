/** Frase de uso frecuente de un cultivo, que se agrega a la observacion con un boton. */
export interface ObservacionRapida {
  id: number;
  productoId: number;
  etiqueta: string;
  texto: string;
}

export type ObservacionRapidaRequest = Omit<ObservacionRapida, 'id'>;
