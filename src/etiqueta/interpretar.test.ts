/** Etiquetas inventadas, com o mesmo desenho (posições e erros de leitura) das de verdade. */
import { describe, expect, it } from 'vitest';
import { type LinhaLida, escolherCodigo, interpretarEtiqueta } from './interpretar';

const RUAS = ['Rua Carlos Seidl', 'Rua General Sampaio', 'Rua Praia do Caju', 'Rua Leão XIII', 'Rua B', 'Rua E'];
const l = (x: number, y: number, texto: string, alt = 25): LinhaLida => ({ x, y, texto, alt, larg: texto.length * 9, nota: 0.97 });

describe('código da etiqueta', () => {
  const c = (...t: string[]) => escolherCodigo(t.map((texto) => ({ formato: 'Code128', texto })));
  it.each([
    [['AJ000000000000001'], 'AJ000000000000001', 'anjun'],
    [['KW3000000000001BR'], 'KW3000000000001BR', 'anjun'],
    [['888000000000001'], '888000000000001', 'jtexpress'],
    [['13000000000001$001520930000'], '13000000000001', 'jadlog'],
    [['13000000000001'], '13000000000001', 'jadlog'],
    [['AJ000000000000003', 'KW3000000000001BR'], 'KW3000000000001BR', 'anjun'],
    [['AA000000001BR'], 'AA000000001BR', 'correios'],
    [['https://exemplo.com/x', '42260000000005000144550030000000001000000001', 'AJ000000000000002'], 'AJ000000000000002', 'anjun'],
  ])('%s', (lidos, codigo, transportadora) => expect(c(...lidos)).toEqual({ codigo, transportadora }));
  it('só link ou nota fiscal: não inventa código', () => expect(c('https://exemplo.com', '42260000000005000144550030000000001000000001')).toBeNull());
});

describe('endereço da etiqueta', () => {
  it('Anjun: rua repetida, quebrada em duas linhas e lida com letra trocada', () => {
    const r = interpretarEtiqueta([
      l(194, 550, 'DESTINATÁRIO'), l(540, 550, 'CEP:20931-004'), l(828, 572, 'SKU'), l(194, 593, 'Rita Fagundes'), l(830, 619, '1290000000 Kit 5'),
      l(201, 632, 'Endereço: Rua Carlos Seidl/Caju/Rio de Janeiro/RJ/Rua Carlos'), l(828, 647, '17579'), l(203, 656, 'SeidI 512 - Casa'),
      l(280, 732, 'RJ-W-FQ000', 44), l(209, 885, 'REMETENTE'), l(208, 904, 'LOJA QUALQUER'), l(207, 990, 'Rua General Sampaio, 9'),
    ], RUAS);
    expect(r).toEqual({ nome: 'Rita Fagundes', rua: 'Rua Carlos Seidl', numero: '512', complemento: '', cep: '20931004', ruaConhecida: true });
  });
  it('Shein: empresa depois da rua e o número sozinho na linha de baixo', () => {
    const r = interpretarEtiqueta([
      l(57, 799, 'DESTINÁTARIO', 32), l(61, 834, 'Bia nascimento de moura'), l(66, 886, 'Rua Carlos Seidl Oficina Central'), l(595, 878, '45', 58),
      l(67, 929, '77'), l(67, 962, 'Rua Carlos Seidl/Caju'), l(67, 986, 'Rio de Janeiro/RJ'), l(536, 1002, 'CEP:20931003'), l(514, 1085, 'Remetente'),
    ], RUAS);
    expect(r).toMatchObject({ nome: 'Bia Nascimento de Moura', rua: 'Rua Carlos Seidl', numero: '77', complemento: 'Oficina Central', cep: '20931003' });
  });
  it('Jadlog: rua que o Street ainda não conhece, com bloco e apartamento', () => {
    const r = interpretarEtiqueta([
      l(294, 743, 'CAIO HENRIQUE DE SOUZA', 32), l(852, 748, 'JADLOG'), l(294, 769, 'RUA PETER LUND 99 BL.A2 / AP101 C', 32), l(295, 798, 'AJU', 28),
      l(295, 820, 'BI.A2 / ap101 Caju', 32), l(298, 844, '20930390 Rio de Janeiro RJ', 31),
    ], RUAS);
    expect(r).toMatchObject({ nome: 'Caio Henrique de Souza', rua: 'Rua Peter Lund', numero: '99', ruaConhecida: false, cep: '20930390' });
    expect(r.complemento.toUpperCase()).toBe('BL.A2 / AP101');
  });
  it('Kwai: a linha da rua sumiu. Traz o nome e o CEP e deixa a rua para a pessoa, sem usar a do remetente', () => {
    const r = interpretarEtiqueta([
      l(192, 486, 'ESTINATARIO', 27), l(169, 514, 'Leo Fernandes da rocha', 38), l(165, 566, 'Janelro', 31), l(161, 607, '20931-005', 34),
      l(160, 804, 'REMETENTE', 30), l(162, 862, 'Rua Nossa Senhora do Rosárlo,495,Centro', 29),
    ], RUAS);
    expect(r).toEqual({ nome: 'Leo Fernandes da Rocha', rua: '', numero: '', complemento: '', cep: '20931005', ruaConhecida: false });
  });
  it('rua de letra só vale inteira: "Rua B" não vira "Rua E"', () => {
    expect(interpretarEtiqueta([l(10, 10, 'Ana Paula Reis'), l(10, 40, 'Rua B, 14 casa 2')], RUAS)).toMatchObject({ rua: 'Rua B', numero: '14', complemento: 'Casa 2', nome: 'Ana Paula Reis' });
  });
  it('foto sem nada: tudo vazio', () => expect(interpretarEtiqueta([], RUAS).rua).toBe(''));
});
