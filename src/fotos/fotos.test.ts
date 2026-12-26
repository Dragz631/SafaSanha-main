import { describe, expect, it } from 'vitest';
import { type Gaveta, criarFila } from './fila';
import { type FotoGuardada, NITIDEZ_MINIMA, esperaDaTentativa, nitidez, provaDoPacote } from './tipos';

/** Uma gaveta na memória que sobrevive a "fechar o app" (criar outra fila com a mesma gaveta). */
function gaveta() {
  const m = new Map<string, FotoGuardada>();
  const g: Gaveta = { todas: async () => [...m.values()], guardar: async (f) => void m.set(f.id, structuredClone(f)), apagar: async (id) => void m.delete(id) };
  return { m, g };
}
const foto = () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' });
const aceitaTudo = async (f: { pacotes: string[] }) => ({ aceitos: f.pacotes, esperando: [], recusados: [] });
const erro = (mensagem: string, status = 0) => Object.assign(new Error(mensagem), { status });

function cenario() {
  let t = Date.parse('2026-12-24T12:00:00Z');
  const { m, g } = gaveta();
  const fila = criarFila(g, () => t);
  const base = { ajudanteId: 'raul', arquivo: foto(), concluida: false };
  return { fila, m, g, base, passa: (s: number) => (t += s * 1000), agora: () => t };
}

describe('fila de fotos', () => {
  it('a foto é guardada no clique, sobrevive a fechar o app e só vai depois de a entrega ser concluída', async () => {
    const { fila, g, base, agora } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1'], tipos: ['pacote'] });
    expect(await fila.enviar(aceitaTudo, 'raul')).toBe(0);
    const depoisDeReabrir = criarFila(g, agora);
    await depoisDeReabrir.liberar(['p1']);
    expect(await depoisDeReabrir.enviar(aceitaTudo, 'raul')).toBe(1);
    const [f] = depoisDeReabrir.ver().fotos;
    expect(f).toMatchObject({ estado: 'enviada', arquivo: null });
    expect(provaDoPacote([f], 'p1')).toMatchObject({ tem: { pacote: true, local: false }, completa: false, indo: false });
  });

  it('pacote da etiqueta: a foto espera o HUB dar o id dele, inclusive a tirada bem na hora da troca', async () => {
    const { fila, base } = cenario();
    await fila.guardar({ ...base, pacotes: ['del_1'], tipos: ['pacote'], concluida: true });
    expect(await fila.enviar(aceitaTudo, 'raul')).toBe(0);
    await fila.trocarPacote('del_1', 'p1');
    await fila.guardar({ ...base, pacotes: ['del_1'], tipos: ['local'], concluida: true });
    const idas: string[][] = [];
    expect(await fila.enviar(async (f) => { idas.push(f.pacotes); return aceitaTudo(f); }, 'raul')).toBe(2);
    expect(idas).toEqual([['p1'], ['p1']]);
    expect(provaDoPacote(fila.ver().fotos, 'p1').completa).toBe(true);
  });

  it('sem internet nada se perde: espera cada vez mais, para de insistir nas outras e volta sozinha', async () => {
    const { fila, base, passa } = cenario();
    for (const p of ['p1', 'p2']) await fila.guardar({ ...base, pacotes: [p], tipos: ['pacote', 'local'], concluida: true });
    let chamadas = 0;
    const fora = async () => { chamadas++; throw erro('HUB não respondeu'); };
    await fila.enviar(fora, 'raul');
    expect(chamadas).toBe(1);
    expect(fila.ver().fotos.every((f) => f.estado === 'na_fila' && f.arquivo)).toBe(true);
    expect(fila.ver().fotos[0].aviso).toContain('guardada aqui');
    expect([1, 2, 3, 10].map(esperaDaTentativa)).toEqual([15_000, 30_000, 60_000, 300_000]);
    passa(16);
    expect(await fila.enviar(aceitaTudo, 'raul')).toBe(2);
    expect(provaDoPacote(fila.ver().fotos, 'p2')).toMatchObject({ completa: true, indo: false });
  });

  it('lote: o HUB aceita uns e pede para esperar outros; só os que faltam vão de novo', async () => {
    const { fila, base, passa } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1', 'p2', 'p3'], tipos: ['local'], concluida: true });
    const idas: string[][] = [];
    await fila.enviar(async (f) => { idas.push(f.pacotes); return { aceitos: ['p1', 'p3'], esperando: ['p2'], recusados: [] }; }, 'raul');
    expect(fila.ver().fotos[0].estado).toBe('na_fila');
    passa(16);
    await fila.enviar(async (f) => { idas.push(f.pacotes); return aceitaTudo(f); }, 'raul');
    expect(idas).toEqual([['p1', 'p2', 'p3'], ['p2']]);
    expect(provaDoPacote(fila.ver().fotos, 'p1').tem.local).toBe(true);
    expect(fila.ver().fotos[0].estado).toBe('enviada');
  });

  it('lote com pacote desmarcado: a foto só vale para os que foram entregues', async () => {
    const { fila, base } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1', 'p2'], tipos: ['local'] });
    await fila.liberar(['p1']);
    expect(fila.ver().fotos[0]).toMatchObject({ deQuem: ['p1'], pacotes: ['p1'], estado: 'na_fila' });
  });

  it('foto que não serve (400) ou de pacote que não é dele para e diz por quê; 401 e 500 continuam na fila', async () => {
    const { fila, base, passa } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1'], tipos: ['pacote'], concluida: true });
    await fila.enviar(async () => { throw erro('entre de novo', 401); }, 'raul');
    expect(fila.ver().fotos[0].estado).toBe('na_fila');
    passa(20);
    await fila.enviar(async () => { throw erro('o arquivo não é uma imagem', 400); }, 'raul');
    expect(provaDoPacote(fila.ver().fotos, 'p1')).toMatchObject({ recusada: 'o arquivo não é uma imagem', tem: { pacote: false } });
    await fila.guardar({ ...base, pacotes: ['p9'], tipos: ['pacote'], concluida: true });
    await fila.enviar(async () => ({ aceitos: [], esperando: [], recusados: [{ pacoteId: 'p9', codigo: 'NAO_E_DO_AJUDANTE', mensagem: 'o pacote não está com Raul' }] }), 'raul');
    expect(provaDoPacote(fila.ver().fotos, 'p9').recusada).toBe('o pacote não está com Raul');
  });

  it('duas chamadas ao mesmo tempo não mandam a mesma foto duas vezes, e a de outro ajudante espera ele voltar', async () => {
    const { fila, base } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1'], tipos: ['pacote'], concluida: true });
    await fila.guardar({ ...base, ajudanteId: 'diego', pacotes: ['p2'], tipos: ['pacote'], concluida: true });
    let idas = 0;
    const lento = async (f: { pacotes: string[] }) => { idas++; await new Promise((r) => setTimeout(r, 5)); return aceitaTudo(f); };
    await Promise.all([fila.enviar(lento, 'raul'), fila.enviar(lento, 'raul')]);
    expect(idas).toBe(1);
    expect(fila.ver().fotos.map((f) => f.estado)).toEqual(['enviada', 'na_fila']);
  });

  it('entrega que virou insucesso joga fora a foto que ainda não foi; registro velho de foto enviada some', async () => {
    const { fila, m, g, base, passa, agora } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1'], tipos: ['pacote'] });
    await fila.descartar(['p1']);
    expect(m.size).toBe(0);
    await fila.guardar({ ...base, pacotes: ['p2'], tipos: ['pacote'], concluida: true });
    await fila.enviar(aceitaTudo, 'raul');
    passa(5 * 24 * 3600);
    const reaberta = criarFila(g, agora);
    await reaberta.pronta;
    expect(reaberta.ver().fotos).toEqual([]);
  });
});

describe('nitidez', () => {
  it('borda firme dá nota alta; a mesma imagem borrada cai abaixo do mínimo', () => {
    const L = 120, A = 80;
    const firme = new Uint8ClampedArray(L * A).map((_, i) => (Math.floor((i % L) / 4) % 2 ? 230 : 25));
    const borrar = (o: Uint8ClampedArray, r: number) => o.map((_, i) => { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const x = (i % L) + k; if (x >= 0 && x < L) (s += o[i + k], n++); } return s / n; });
    expect(nitidez(firme, L, A)).toBeGreaterThan(NITIDEZ_MINIMA * 20);
    expect(nitidez(borrar(firme, 8), L, A)).toBeLessThan(NITIDEZ_MINIMA * 3);
    expect(nitidez(new Uint8ClampedArray(L * A).fill(128), L, A)).toBe(0);
  });
});

describe('foto que o celular não consegue mais abrir', () => {
  it('para de insistir, pede outra e não segura as que estão boas', async () => {
    const { fila, base } = cenario();
    await fila.guardar({ ...base, pacotes: ['p1'], tipos: ['pacote'], concluida: true });
    await fila.guardar({ ...base, pacotes: ['p2'], tipos: ['pacote'], concluida: true });
    const { bytesDaFoto } = await import('./bytes');
    const estragada = { arrayBuffer: async () => { throw new Error('WebKitBlobResource error 1'); } } as unknown as Blob;
    let n = 0;
    await fila.enviar(async (f) => { await bytesDaFoto(n++ === 0 ? estragada : f.arquivo); return aceitaTudo(f); }, 'raul');
    const [a, b] = fila.ver().fotos;
    expect(a).toMatchObject({ estado: 'recusada' });
    expect(a.aviso).toContain('Tire de novo');
    expect(b.estado).toBe('enviada');
  });
});
