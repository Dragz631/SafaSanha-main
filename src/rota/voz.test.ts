import { describe, expect, it } from 'vitest';
import { entenderFala } from './voz';

describe('falar o pacote', () => {
  it.each([
    ['casa 45', { numero: '45' }],
    ['45 apartamento 302 Maria', { numero: '45', complemento: 'apartamento 302', nome: 'Maria' }],
    ['número 950 casa 2 João Pedro', { numero: '950', complemento: 'casa 2', nome: 'João Pedro' }],
    ['12A fundos', { numero: '12A', complemento: 'fundos' }],
    ['Dona Rita', { nome: 'Dona Rita' }],
  ])('%s', (frase, esperado) => expect(entenderFala(frase)).toEqual(esperado));
});
