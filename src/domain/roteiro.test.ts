import { describe, expect, it } from 'vitest';
import base from '../mapa/caju.json';
import { type Ponto, type RuaDoMapa, comprimento } from './mapa';
import { type BaseDoMapa, type MapaDoHub, comFila, localizar, montarMapa, planejar } from './mapaDaCaixa';
import { montarRoteiro } from './roteiro';

const rua = (id: string, ...p: Ponto[]): RuaDoMapa => ({ id, nome: id, linhas: [p], metros: Math.round(comprimento(p)), repetida: false });
const linhas = (r: RuaDoMapa[]) => r.flatMap((x) => x.linhas);
const HUB: MapaDoHub = { caixas: [{ id: 'q', nome: 'Quinta do Caju', pedida: true, ruas: ['Rua Ademir Leal', 'Rua Circular', 'Travessa José Pinheiro'], area: null }], nomes: {}, desenhadas: [], apelidos: {}, casas: [], minhas: [] };

/** Confere contra TODAS as ordens possíveis, medindo só pela ligação em linha reta (sem mapa). */
function forcaBruta(r: RuaDoMapa[]): number {
  let menor = Infinity;
  const anda = (usadas: Set<number>, fim: Ponto | null, soma: number) => {
    if (soma >= menor) return;
    if (usadas.size === r.length) { menor = soma; return; }
    r.forEach((x, i) => {
      if (usadas.has(i)) return;
      const [a, b] = [x.linhas[0][0], x.linhas[0][x.linhas[0].length - 1]];
      for (const [e, s] of [[a, b], [b, a]]) anda(new Set([...usadas, i]), s, soma + (fim ? Math.hypot(fim[0] - e[0], fim[1] - e[1]) : 0));
    });
  };
  anda(new Set(), null, 0);
  return menor;
}

describe('ordem das ruas', () => {
  it('três ruas emendadas: sai de uma e já entra na outra', () => {
    const r = [rua('C', [200, 0], [300, 0]), rua('A', [0, 0], [100, 0]), rua('B', [200, 0], [100, 0])];
    const x = montarRoteiro(r, linhas(r), new Set());
    expect([x.ordem.join(''), x.metros]).toEqual([expect.stringMatching(/^(ABC|CBA)$/), 300]);
    expect(montarRoteiro(r, linhas(r), new Set(), 'B').ordem[0]).toBe('B');
  });
  it('beco sem saída: volta andando por ele, não pula o muro', () => {
    const r = [rua('beco', [0, 0], [0, 100]), rua('outra', [10, 100], [200, 100])];
    const principal: Ponto[] = [[0, 0], [250, 0], [250, 100], [200, 100]];
    const x = montarRoteiro(r, [...linhas(r), principal], new Set());
    expect(x.metros).toBe(100 + 190 + 400); // do pé do beco dá a volta pela principal: 250 + 100 + 50
  });
  it('beco desenhado à mão gruda na rua mesmo sem encostar certinho', () => {
    const r = [rua('grande', [0, 0], [100, 0]), rua('beco', [50, 6], [50, 80])];
    const x = montarRoteiro(r, linhas(r), new Set([r[1].linhas[0]]));
    expect(x.metros).toBe(100 + 74 + 56); // 50 m até o meio + 6 m da emenda
  });
  it('é a melhor ordem possível até 7 ruas e chega perto disso com muitas', () => {
    let s = 7;
    const sorte = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let t = 0; t < 12; t++) {
      const r = Array.from({ length: 6 }, (_, i) => { const [x, y] = [sorte() * 400, sorte() * 400]; return rua(`r${i}`, [x, y], [x + sorte() * 60, y + sorte() * 60]); });
      const x = montarRoteiro(r, [], new Set());
      const andado = x.metros - r.reduce((n, k) => n + comprimento(k.linhas[0]), 0);
      expect(Math.abs(andado - forcaBruta(r) * 1.6)).toBeLessThan(0.6);
    }
    const muitas = Array.from({ length: 24 }, (_, i) => rua(`m${i}`, [i * 30, 0], [i * 30 + 30, 0])).sort(() => sorte() - 0.5);
    const x = montarRoteiro(muitas, linhas(muitas), new Set());
    expect([new Set(x.ordem).size, x.metros]).toEqual([24, 720]);
  });
});

describe('rua que não é uma linha só', () => {
  it('volta fechada com rabo: anda a volta inteira, sem cortar caminho', () => {
    const r: RuaDoMapa = { id: 'circular', nome: 'c', metros: 450, repetida: false, linhas: [[[0, 0], [50, 0]], [[50, 0], [150, 0], [150, 100], [50, 100], [50, 0]]] };
    const x = montarRoteiro([r], r.linhas, new Set());
    expect([x.metros, comprimento(x.passos[0].dentro)]).toEqual([450, 450]);
  });
  it('volta fechada: entra pelo lado mais perto; galho: vai e volta', () => {
    const volta: RuaDoMapa = { id: 'v', nome: 'v', metros: 400, repetida: false, linhas: [[[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]] };
    const lado = rua('l', [100, 100], [300, 100]);
    expect(montarRoteiro([volta, lado], [...volta.linhas, ...lado.linhas], new Set()).metros).toBe(600);
    const galho: RuaDoMapa = { id: 'g', nome: 'g', metros: 220, repetida: false, linhas: [[[0, 0], [100, 0], [200, 0]], [[100, 0], [100, 20]]] };
    expect(montarRoteiro([galho], galho.linhas, new Set()).metros).toBe(240);
  });
  it('trinta ruas numa conta que o celular aguenta', () => {
    const r = Array.from({ length: 30 }, (_, i) => rua(`q${i}`, [(i % 6) * 40, Math.floor(i / 6) * 40], [(i % 6) * 40 + 30, Math.floor(i / 6) * 40]));
    const t = performance.now();
    expect(montarRoteiro(r, linhas(r), new Set()).ordem).toHaveLength(30);
    expect(performance.now() - t).toBeLessThan(3000);
  });
});

describe('mapa da região', () => {
  const B = base as unknown as BaseDoMapa;
  it('mostra o que falta e aceita marca, apelido e desfazer sem internet', () => {
    const area = null;
    const falta = (m: MapaDoHub) => localizar(m.caixas[0].ruas, montarMapa(B, m), m.apelidos, area).filter((x) => !x.rua).map((x) => x.nome);
    expect(falta(HUB)).toEqual(['Rua Circular', 'Travessa José Pinheiro']);
    const fila = [
      { regiaoId: 'q', acao: { tipo: 'apelido' as const, rua: 'Rua Circular', igual: 'Rua Circular da Quinta do Caju' } },
      { regiaoId: 'q', acao: { tipo: 'rua' as const, id: 'street-1', nome: 'Travessa José Pinheiro', pontos: [[2080, 560], [2110, 600]] as Ponto[] } },
    ];
    expect(falta(comFila(HUB, fila))).toEqual([]);
    expect(falta(comFila(HUB, [...fila, { regiaoId: 'q', acao: { tipo: 'tirar', alvo: 'street-1' } }]))).toEqual(['Travessa José Pinheiro']);
    expect(HUB.desenhadas).toEqual([]);
  });
  it('no mapa de verdade da Quinta: Ademir Leal, Manuel Miguel e Abílio são emendadas, sem andar à toa', () => {
    const m = montarMapa(B, HUB);
    const p = planejar(['Travessa Abílio', 'Rua Ademir Leal', 'Beco Que Ninguém Marcou', 'Travessa Manuel Miguel'], m, {}, null);
    expect(p.faltam).toEqual(['Beco Que Ninguém Marcou']);
    expect(p.ordem[1]).toBe('Travessa Manuel Miguel');
    const soRuas = p.roteiro.ordem.reduce((n, id) => n + m.ruas.find((r) => r.id === id)!.metros, 0);
    expect(p.roteiro.metros - soRuas).toBeLessThan(5);
  });
});
