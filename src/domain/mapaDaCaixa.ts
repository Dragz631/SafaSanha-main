/**
 * O MAPA DA REGIÃO que está com o ajudante: junta o mapa do Caju, o que o HUB já sabe e o que ele marcou agora (mesmo sem
 * internet), e responde: que ruas faltam marcar? em que ordem passar? Regras puras, sem tela.
 */
import { type CasaMarcada, type Ponto, type RuaDoMapa, comprimento, distancia, juntarRuas, nomeNosPacotes, parteDentro } from './mapa';
import { idLogradouro } from './logradouro';
import { montarRoteiro, type Roteiro } from './roteiro';

export type AcaoDoMapa =
  | { tipo: 'via'; via: string; nome: string }
  | { tipo: 'rua'; id: string; nome: string; pontos: Ponto[] }
  | { tipo: 'apelido'; rua: string; igual: string }
  | { tipo: 'tirar'; alvo: string };
export interface AcaoNaFila { regiaoId: string; acao: AcaoDoMapa }

export interface CaixaNoMapa { id: string; nome: string; pedida: boolean; ruas: string[]; area: Ponto[] | null }
export interface MapaDoHub {
  caixas: CaixaNoMapa[];
  nomes: Record<string, string>;
  desenhadas: { id: string; nome: string; pontos: Ponto[] }[];
  apelidos: Record<string, string>;
  casas: CasaMarcada[];
  minhas: string[];
}
export interface BaseDoMapa { w: number; h: number; ruas: { i: string; t: number; p: number[]; n?: string }[]; casas: number[][]; agua: number[][]; verde: number[][]; bairros: { n: string; p: number[] }[] }

const VAZIO: MapaDoHub = { caixas: [], nomes: {}, desenhadas: [], apelidos: {}, casas: [], minhas: [] };
export const chaveDaAcao = (a: AcaoDoMapa) => (a.tipo === 'via' ? a.via : a.tipo === 'rua' ? a.id : a.tipo === 'apelido' ? `apelido:${idLogradouro(a.rua)}` : a.alvo);

/** O que ele acabou de fazer aparece na hora; o HUB confirma quando houver internet. */
export function comFila(mapa: MapaDoHub | null, fila: readonly AcaoNaFila[]): MapaDoHub {
  const m = structuredClone({ ...VAZIO, ...mapa });
  for (const { regiaoId, acao: a } of fila) {
    const k = chaveDaAcao(a);
    if (a.tipo === 'tirar') {
      delete m.nomes[k];
      delete m.apelidos[k.replace(/^apelido:/, '')];
      m.desenhadas = m.desenhadas.filter((d) => d.id !== k);
      m.minhas = m.minhas.filter((x) => x !== k);
      continue;
    }
    if (a.tipo === 'via') m.nomes[a.via] = a.nome;
    else if (a.tipo === 'rua') { if (!m.desenhadas.some((d) => d.id === a.id)) m.desenhadas.push({ id: a.id, nome: a.nome, pontos: a.pontos }); }
    else m.apelidos[idLogradouro(a.rua)] = a.igual;
    if (!m.minhas.includes(k)) m.minhas.push(k);
    const caixa = m.caixas.find((c) => c.id === regiaoId);
    const nome = a.tipo === 'apelido' ? a.rua : a.nome;
    if (caixa && !caixa.ruas.some((r) => idLogradouro(r) === idLogradouro(nome))) caixa.ruas.push(nome);
  }
  return m;
}

/** Vias expressas e viadutos não recebem pacote nem servem de caminho a pé. */
const SEM_ENTREGA = /^(linha|ponte|liga[cç][aã]o|viaduto|passarela|elevado|brt|transbrasil|via local)\b/i;
const emPares = (p: number[]) => Array.from({ length: p.length / 2 }, (_, i): Ponto => [p[i * 2], p[i * 2 + 1]]);

export interface MapaMontado { ruas: RuaDoMapa[]; linhas: Ponto[][]; soltas: Set<readonly Ponto[]> }
export function montarMapa(base: BaseDoMapa, m: MapaDoHub): MapaMontado {
  const daBase = base.ruas.filter((r) => r.t > 0).map((r) => ({ id: r.i, nome: r.n ?? m.nomes[r.i] ?? null, pontos: emPares(r.p) }));
  return {
    ruas: juntarRuas([...daBase, ...m.desenhadas]).filter((r) => !SEM_ENTREGA.test(r.nome)),
    linhas: [...daBase, ...m.desenhadas].map((r) => r.pontos),
    soltas: new Set(m.desenhadas.map((r) => r.pontos)),
  };
}

export interface RuaLocalizada { nome: string; rua: RuaDoMapa | null }

/** Cada rua da caixa → onde ela está. Nome que existe em mais de um lugar: vale a que está na área, ou a mais perto das outras. */
export function localizar(nomes: readonly string[], mapa: MapaMontado, apelidos: Record<string, string>, area: Ponto[] | null): RuaLocalizada[] {
  const noMapa = [...new Set(mapa.ruas.map((r) => r.nome))];
  const candidatas = nomes.map((nome) => {
    const achado = nomeNosPacotes(apelidos[idLogradouro(nome)] ?? nome, noMapa);
    return { nome, l: achado ? mapa.ruas.filter((r) => idLogradouro(r.nome) === idLogradouro(achado)) : [] };
  });
  const meio = (r: RuaDoMapa) => r.linhas[0][r.linhas[0].length >> 1];
  const certas = candidatas.filter((c) => c.l.length === 1).map((c) => meio(c.l[0]));
  const perto = (r: RuaDoMapa) => certas.reduce((s, p) => s + distancia(p, meio(r)), 0);
  return candidatas.map(({ nome, l }) => ({
    nome,
    rua: l.length < 2 ? (l[0] ?? null) : ((area && l.find((r) => parteDentro(r.linhas, area) >= 0.15)) || (certas.length ? [...l].sort((a, b) => perto(a) - perto(b))[0] : null)),
  }));
}

export interface Plano {
  /** Nomes das ruas de hoje na ordem de passar. Duas escritas da mesma rua ficam juntas. */
  ordem: string[];
  /** Ruas de hoje que ninguém marcou ainda: a ordem não as inclui. */
  faltam: string[];
  roteiro: Roteiro;
}
export function planejar(ruasDeHoje: readonly string[], mapa: MapaMontado, apelidos: Record<string, string>, area: Ponto[] | null, comecarPor?: string): Plano {
  const onde = localizar(ruasDeHoje, mapa, apelidos, area);
  const fazer = [...new Map(onde.flatMap((o) => (o.rua ? [[o.rua.id, o.rua] as const] : []))).values()];
  const primeira = comecarPor ? onde.find((o) => idLogradouro(o.nome) === idLogradouro(comecarPor))?.rua?.id : undefined;
  const roteiro = montarRoteiro(fazer, mapa.linhas, mapa.soltas, primeira);
  return { ordem: roteiro.ordem.flatMap((id) => onde.filter((o) => o.rua?.id === id).map((o) => o.nome)), faltam: onde.filter((o) => !o.rua).map((o) => o.nome), roteiro };
}

/** GPS → metros do mapa (o mesmo canto e a mesma escala de `scripts/mapa-caju.py`, no HUB). */
export const doGps = (lat: number, lon: number): Ponto => [(lon + 43.233) * 111320 * Math.cos((22.88 * Math.PI) / 180), (-22.869 - lat) * 110574];
export const tamanho = comprimento;
