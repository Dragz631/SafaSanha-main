import { describe, expect, it } from 'vitest';
import { type ItemSaida, marcarExportados } from '../domain/cargaHub';
import { URL_PADRAO_HUB, transporteHttp, urlDoHub } from './transporteHub';

describe('endereço do HUB', () => {
  it('em produção (Vercel) sem endereço salvo = vazio: o Street não fala com o HUB', () => {
    expect(urlDoHub(null, 'safa-sanha.vercel.app')).toBe('');
    expect(urlDoHub('', 'safa-sanha.vercel.app')).toBe('');
    expect(urlDoHub('   ', 'safa-sanha.vercel.app')).toBe('');
  });
  it('em desenvolvimento local o padrão continua sendo localhost:4100', () => {
    expect(urlDoHub(null, 'localhost')).toBe(URL_PADRAO_HUB);
    expect(urlDoHub(undefined, '127.0.0.1')).toBe(URL_PADRAO_HUB);
  });
  it('o endereço que o Hugo informou vale em qualquer lugar (sem barra no fim)', () => {
    expect(urlDoHub('http://localhost:4100/', 'safa-sanha.vercel.app')).toBe('http://localhost:4100');
  });
});

describe('fila de envio', () => {
  const ev = (id: string): ItemSaida => ({
    id_evento: id, tipo: 'ENTREGA_REGISTRADA', carga_id: 'c1', hub_pacote_id: id, codigo: id,
    ocorrido_em: 'x', recebedor: null, exportado_em: null,
  });
  it('marca só os eventos enviados: o que nasceu durante o envio continua pendente', () => {
    const r = marcarExportados([ev('a'), ev('b')], 'agora', new Set(['a']));
    expect(r.map((e) => e.exportado_em)).toEqual(['agora', null]);
  });
});

describe('token vencido', () => {
  it('renova uma vez com o refresh token e repete o pedido', async () => {
    const chamadas: string[] = [];
    const resp = (status: number, corpo: unknown) => ({ ok: status < 400, status, json: async () => corpo }) as Response;
    const original = globalThis.fetch;
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
      chamadas.push(`${url.split('/api/street')[1]} ${auth}`);
      if (url.endsWith('/renovar')) return resp(200, { token: 'novo', renovar: 'r2' });
      return auth === 'Bearer novo' ? resp(200, []) : resp(401, { codigo: 'TOKEN_EXPIRADO' });
    }) as typeof fetch;
    try {
      let token = 'velho';
      let renovar = 'r1';
      const t = transporteHttp('http://hub', { token: () => token, renovar: () => renovar, aoRenovar: (n, r) => { token = n; if (r) renovar = r; } });
      await expect(t.cargasDoPerfil('p1')).resolves.toEqual({ cargas: [], marca: null });
      expect(chamadas).toEqual(['/perfis/p1/cargas Bearer velho', '/renovar Bearer velho', '/perfis/p1/cargas Bearer novo']);
      expect([token, renovar]).toEqual(['novo', 'r2']);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('carga que não mudou', () => {
  it('leva a marca da última; resposta vazia (204) vira null; mudou, vem com a marca nova', async () => {
    const original = globalThis.fetch;
    const urls: string[] = [];
    globalThis.fetch = (async (url: string) => {
      urls.push(url.split('/perfis/')[1]);
      return url.includes('tenho=m1') ? ({ ok: true, status: 204, json: async () => { throw new Error('vazio'); }, headers: new Headers() } as unknown as Response) : ({ ok: true, status: 200, json: async () => [{ carga: 1 }], headers: new Headers({ 'X-Marca': 'm1' }) } as unknown as Response);
    }) as typeof fetch;
    try {
      const t = transporteHttp('http://hub');
      expect(await t.cargasDoPerfil('p1')).toEqual({ cargas: [{ carga: 1 }], marca: 'm1' });
      expect(await t.cargasDoPerfil('p1', 'm1')).toBeNull();
      expect(urls).toEqual(['p1/cargas', 'p1/cargas?tenho=m1']);
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe('foto e entrega ao mesmo tempo com o token vencido', () => {
  it('renovam UMA vez só (o código de renovar é de uso único) e as duas passam', async () => {
    const original = globalThis.fetch;
    const resp = (status: number, corpo: unknown) => ({ ok: status < 400, status, json: async () => corpo }) as Response;
    let validos = new Set(['r1']);
    let renovacoes = 0;
    const tipos: string[] = [];
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
      await new Promise((r) => setTimeout(r, 3));
      const h = (init?.headers ?? {}) as Record<string, string>;
      if (url.endsWith('/renovar')) {
        const codigo = JSON.parse(String(init!.body)).renovar;
        if (!validos.has(codigo)) return resp(401, { codigo: 'SESSAO_INVALIDA' });
        renovacoes++;
        validos = new Set(['r2']);
        return resp(200, { token: 'novo', renovar: 'r2' });
      }
      if (h.Authorization !== 'Bearer novo') return resp(401, {});
      tipos.push(h['Content-Type'] ?? '-');
      return resp(200, url.includes('/fotos?') ? { aceitos: ['p1'], esperando: [], recusados: [] } : []);
    }) as typeof fetch;
    try {
      let token = 'velho';
      let renovar = 'r1';
      const t = transporteHttp('http://hub', { token: () => token, renovar: () => renovar, aoRenovar: (n, r) => { token = n; if (r) renovar = r; } });
      const foto = { ajudanteId: 'a', pacotes: ['p1', 'p2'], tipos: ['pacote' as const, 'local' as const], arquivo: new Blob(['x'], { type: 'image/jpeg' }), tiradaEm: '2026-12-24T12:00:00.000Z' };
      const [r] = await Promise.all([t.enviarFoto(foto), t.cargasDoPerfil('a'), t.enviarFoto(foto), t.perfis()]);
      expect(r.aceitos).toEqual(['p1']);
      expect(renovacoes).toBe(1);
      expect(tipos.sort()).toEqual(['-', '-', 'image/jpeg', 'image/jpeg']);
    } finally {
      globalThis.fetch = original;
    }
  });
});
