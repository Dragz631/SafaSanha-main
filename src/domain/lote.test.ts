import { describe, expect, it } from 'vitest';
import { lerLote } from './lote';

describe('vários pacotes de uma vez', () => {
  it.each([
    ['563 apto 302 Diego', { numero: '563', complemento: 'apto 302', nome: 'Diego' }],
    ['563 (Apto 302) Diego', { numero: '563', complemento: 'Apto 302', nome: 'Diego' }],
    ['48 Casa 2 Kely Souza', { numero: '48', complemento: 'Casa 2', nome: 'Kely Souza' }],
    ['785 Bloco B Rafael', { numero: '785', complemento: 'Bloco B', nome: 'Rafael' }],
    ['311 Fundos Ana', { numero: '311', complemento: 'Fundos', nome: 'Ana' }],
    ['casa 45 Maria', { numero: '45', complemento: '', nome: 'Maria' }],
    ['12A - João', { numero: '12A', complemento: '', nome: 'João' }],
    ['Dona Rita', { numero: 'S/N', complemento: '', nome: 'Dona Rita' }],
  ])('%s', (linha, esperado) => expect(lerLote(linha)).toEqual([esperado]));
  it('separa por linha, vírgula e ponto e vírgula', () => expect(lerLote('1 A na\n2, 3; 4\n\n').map((l) => l.numero)).toEqual(['1', '2', '3', '4']));
});
