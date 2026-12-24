import { describe, expect, it } from 'vitest';
import { type Recebedor, descreverRecebedor, recebedorDoRotulo, rotuloDoRecebedor } from './recebedor';

const r = (tipo: Recebedor['tipo'], detalhe = '', parentesco = ''): Recebedor => ({ tipo, detalhe, parentesco });

describe('quem recebeu', () => {
  it.each([
    [r('proprio_morador', 'ignorado'), 'Próprio Morador', ''],
    [r('vizinho'), 'Vizinho', ''],
    [r('vizinho', '12'), 'Vizinho (Nº 12)', 'Nº 12'],
    [r('vizinho', 'Dona Rita'), 'Vizinho (Dona Rita)', 'Dona Rita'],
    [r('familiar', 'João', 'Filho'), 'Familiar (Filho: João)', 'Filho (João)'],
    [r('familiar', '', 'Mãe'), 'Familiar (Mãe)', 'Mãe'],
    [r('local_seguro', 'na grade'), 'Local Seguro (na grade)', 'na grade'],
    [r('terceiros'), 'Terceiros', ''],
  ])('%o', (x, texto, rotulo) => {
    expect(descreverRecebedor(x)).toBe(texto);
    expect(rotuloDoRecebedor(x)).toBe(rotulo);
  });
  it('tocar no conhecido devolve o mesmo registro', () => {
    for (const x of [r('vizinho', '12'), r('vizinho', 'Dona Rita'), r('familiar', 'João', 'Filho'), r('familiar', '', 'Mãe'), r('portaria', 'Carlos')])
      expect(descreverRecebedor(recebedorDoRotulo(x.tipo, rotuloDoRecebedor(x)))).toBe(descreverRecebedor(x));
  });
});
