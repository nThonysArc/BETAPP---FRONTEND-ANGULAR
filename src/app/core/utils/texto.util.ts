/** Minusculas y sin tildes, para comparar lo que se escribe con lo guardado ("Ramon" encuentra "Ramón"). */
export function normalizar(texto: string): string {
  return texto.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim();
}

/** Los elementos cuyo nombre contiene TODAS las palabras buscadas, en cualquier orden. */
export function filtrarPorNombre<T>(lista: T[], busqueda: string, nombre: (item: T) => string): T[] {
  const palabras = normalizar(busqueda).split(/\s+/).filter(Boolean);
  if (palabras.length === 0) return lista;
  return lista.filter((item) => {
    const n = normalizar(nombre(item));
    return palabras.every((p) => n.includes(p));
  });
}

/** Agrega una frase en una linea nueva sin borrar lo escrito; si ya esta, no la repite. */
export function agregarFrase(actual: string, frase: string): string {
  const texto = actual.trimEnd();
  if (!texto) return frase;
  const yaEsta = texto.split('\n').some((linea) => normalizar(linea) === normalizar(frase));
  return yaEsta ? actual : `${texto}\n${frase}`;
}
