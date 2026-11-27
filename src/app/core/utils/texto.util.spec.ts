import { agregarFrase, filtrarPorNombre } from './texto.util';

describe('texto.util', () => {
  const nombres = ['Ramón Pérez Díaz', 'Ana Muñoz', 'José Ramos'];
  const buscar = (q: string) => filtrarPorNombre(nombres, q, (n) => n);

  it('busca sin importar tildes, mayusculas ni el orden de las palabras', () => {
    expect(buscar('ramon')).toEqual(['Ramón Pérez Díaz']);
    expect(buscar('DIAZ ram')).toEqual(['Ramón Pérez Díaz']);
    expect(buscar('munoz')).toEqual(['Ana Muñoz']);
    expect(buscar('ram')).toEqual(['Ramón Pérez Díaz', 'José Ramos']);
    expect(buscar('  ')).toEqual(nombres);
    expect(buscar('zzz')).toEqual([]);
  });

  it('agrega la frase en una linea nueva y no la duplica', () => {
    expect(agregarFrase('', 'Pasando Clamshell')).toBe('Pasando Clamshell');
    expect(agregarFrase('Paro 10 min ', 'Pasando Clamshell')).toBe('Paro 10 min\nPasando Clamshell');
    expect(agregarFrase('Pasando Clamshell', 'pasando clamshell')).toBe('Pasando Clamshell');
  });
});
