/**
 * A ORDEM DAS RUAS — em que sequência passar por elas andando o mínimo. Contas puras, em metros, em cima do mapa do Caju
 * mais os becos que os ajudantes marcaram. Cada rua tem duas pontas: entra por uma e sai pela outra ("sai de uma, já cai na outra").
 * Rua que não está no mapa não entra na conta: quem chama avisa que ela falta.
 */
import { type Ponto, type RuaDoMapa, comprimento, distancia } from './mapa';

export interface Roteiro {
  /** Ids das ruas (RuaDoMapa.id), na ordem de passar. */
  ordem: string[];
  /** Tudo que se anda, da entrada da primeira à saída da última. */
  metros: number;
  /** O caminho para desenhar, rua por rua: `ir` = da anterior até esta; `dentro` = andando nela. */
  passos: { id: string; ir: Ponto[]; dentro: Ponto[] }[];
}

/** Ponta de beco desenhada à mão até esta distância de uma rua conta como ligada nela. */
const ENCOSTA_M = 16;
/** Sem ligação no mapa: estima pela linha reta, com folga, e fica por último na preferência. */
const FOLGA_SEM_LIGACAO = 1.6;
/** Até aqui a ordem é a melhor possível; com mais ruas, é uma boa ordem melhorada por trocas. */
const EXATO_ATE = 11;

const chave = (p: Ponto) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;

function noSegmento(p: Ponto, a: Ponto, b: Ponto): { t: number; d: number } {
  const c = distancia(a, b) ** 2;
  const t = c === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / c));
  return { t, d: distancia(p, [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]) };
}
function cruza(a: Ponto, b: Ponto, c: Ponto, e: Ponto): { t: number; u: number } | null {
  const det = (b[0] - a[0]) * (e[1] - c[1]) - (b[1] - a[1]) * (e[0] - c[0]);
  if (Math.abs(det) < 1e-9) return null;
  const t = ((c[0] - a[0]) * (e[1] - c[1]) - (c[1] - a[1]) * (e[0] - c[0])) / det;
  const u = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / det;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { t, u } : null;
}

interface Grafo { pontos: Ponto[]; vizinhos: [number, number][][]; no: (p: Ponto) => number }

/** `soltas` = linhas desenhadas à mão: elas não têm ponto em comum com as outras, então a ligação é achada aqui. */
function montarGrafo(linhas: readonly (readonly Ponto[])[], soltas: ReadonlySet<readonly Ponto[]>): Grafo {
  const cortes = linhas.map((l) => l.slice(1).map((): { t: number; p: Ponto }[] => []));
  const emendas: [Ponto, Ponto][] = [];
  const em = (a: Ponto, b: Ponto, t: number): Ponto => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
  linhas.forEach((l, i) => {
    if (!soltas.has(l)) return;
    for (const ponta of [l[0], l[l.length - 1]]) {
      let melhor: { j: number; k: number; t: number; d: number } | null = null;
      linhas.forEach((o, j) => {
        if (j === i) return;
        for (let k = 1; k < o.length; k++) {
          const x = noSegmento(ponta, o[k - 1], o[k]);
          if (x.d <= ENCOSTA_M && (!melhor || x.d < melhor.d)) melhor = { j, k: k - 1, ...x };
        }
      });
      const m = melhor as { j: number; k: number; t: number } | null;
      if (!m) continue;
      const p = em(linhas[m.j][m.k], linhas[m.j][m.k + 1], m.t);
      cortes[m.j][m.k].push({ t: m.t, p });
      emendas.push([ponta, p]);
    }
    linhas.forEach((o, j) => {
      if (j === i || (soltas.has(o) && j < i)) return;
      for (let k = 1; k < l.length; k++) for (let n = 1; n < o.length; n++) {
        const x = cruza(l[k - 1], l[k], o[n - 1], o[n]);
        if (!x) continue;
        const p = em(l[k - 1], l[k], x.t);
        cortes[i][k - 1].push({ t: x.t, p });
        cortes[j][n - 1].push({ t: x.u, p });
      }
    });
  });
  const ids = new Map<string, number>();
  const pontos: Ponto[] = [];
  const vizinhos: [number, number][][] = [];
  const no = (p: Ponto) => {
    const k = chave(p);
    if (!ids.has(k)) { ids.set(k, pontos.length); pontos.push(p); vizinhos.push([]); }
    return ids.get(k)!;
  };
  const ligar = (a: Ponto, b: Ponto) => {
    const [i, j] = [no(a), no(b)];
    if (i === j) return;
    const d = distancia(a, b);
    vizinhos[i].push([j, d]);
    vizinhos[j].push([i, d]);
  };
  linhas.forEach((l, i) => {
    for (let k = 1; k < l.length; k++) {
      const meio = [...cortes[i][k - 1]].sort((a, b) => a.t - b.t).map((c) => c.p);
      const seq = [l[k - 1], ...meio, l[k]];
      for (let n = 1; n < seq.length; n++) ligar(seq[n - 1], seq[n]);
    }
  });
  for (const [a, b] of emendas) ligar(a, b);
  return { pontos, vizinhos, no };
}

function distanciasDe(g: Grafo, origem: number): { d: Float64Array; veio: Int32Array } {
  const n = g.pontos.length;
  const d = new Float64Array(n).fill(Infinity);
  const veio = new Int32Array(n).fill(-1);
  const fila: [number, number][] = [[0, origem]]; // pilha-árvore (menor em cima)
  d[origem] = 0;
  while (fila.length) {
    const [custo, i] = fila[0];
    const ultimo = fila.pop()!;
    if (fila.length) {
      fila[0] = ultimo;
      for (let k = 0; ;) {
        const [e, r] = [2 * k + 1, 2 * k + 2];
        const m = r < fila.length && fila[r][0] < fila[e][0] ? r : e;
        if (m >= fila.length || fila[k][0] <= fila[m][0]) break;
        [fila[k], fila[m]] = [fila[m], fila[k]];
        k = m;
      }
    }
    if (custo > d[i]) continue;
    for (const [j, c] of g.vizinhos[i]) {
      if (custo + c >= d[j]) continue;
      d[j] = custo + c;
      veio[j] = i;
      fila.push([d[j], j]);
      for (let k = fila.length - 1; k > 0;) {
        const pai = (k - 1) >> 1;
        if (fila[pai][0] <= fila[k][0]) break;
        [fila[k], fila[pai]] = [fila[pai], fila[k]];
        k = pai;
      }
    }
  }
  return { d, veio };
}

/** Um jeito de fazer uma rua inteira: entra por `de`, sai por `ate`, andando `trilha`. */
interface Jeito { rua: number; de: Ponto; ate: Ponto; trilha: Ponto[]; /** O mesmo ao contrário. */ oposto: number }
const JEITOS_DA_VOLTA = 6;

/**
 * Anda a rua INTEIRA gastando o mínimo. Rua simples: de uma ponta à outra. Rua que dá a volta (a Circular): faz a volta toda e
 * sai onde fechou. Rua com galho: entra e volta no galho.
 */
function trilhas(r: RuaDoMapa): Ponto[][] {
  const g = montarGrafo(r.linhas, new Set());
  const n = g.pontos.length;
  if (n < 2) return [[g.pontos[0], g.pontos[0]]];
  const arestas: [number, number][] = [];
  g.vizinhos.forEach((v, a) => { for (const [b] of v) if (a < b) arestas.push([a, b]); });
  // Pedaços soltos da mesma rua (falha no mapa): emenda pela menor distância.
  for (;;) {
    const { d } = distanciasDe(g, 0);
    let m: [number, number, number] | null = null;
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) if (Number.isFinite(d[a]) && !Number.isFinite(d[b])) { const x = distancia(g.pontos[a], g.pontos[b]); if (!m || x < m[2]) m = [a, b, x]; }
    if (!m) break;
    arestas.push([m[0], m[1]]);
    g.vizinhos[m[0]].push([m[1], m[2]]);
    g.vizinhos[m[1]].push([m[0], m[2]]);
  }
  const grau = new Array<number>(n).fill(0);
  for (const [a, b] of arestas) { grau[a]++; grau[b]++; }
  let impares = grau.flatMap((x, i) => (x % 2 ? [i] : []));
  // Mais de duas pontas: repete o galho mais curto até sobrarem só a entrada e a saída.
  while (impares.length > 2) {
    let m: { a: number; b: number; d: number; veio: Int32Array } | null = null;
    for (const a of impares) { const x = distanciasDe(g, a); for (const b of impares) if (b !== a && (!m || x.d[b] < m.d)) m = { a, b, d: x.d[b], veio: x.veio }; }
    const { a, b, veio } = m!;
    for (let i = b; veio[i] >= 0; i = veio[i]) arestas.push([veio[i], i]);
    impares = impares.filter((i) => i !== a && i !== b);
  }
  const andar = (inicio: number): Ponto[] => {
    const usada = new Array<boolean>(arestas.length).fill(false);
    const de: number[][] = Array.from({ length: n }, () => []);
    arestas.forEach(([a, b], i) => { de[a].push(i); de[b].push(i); });
    const pilha = [inicio];
    const saida: number[] = [];
    while (pilha.length) {
      const a = pilha[pilha.length - 1];
      const i = de[a].pop();
      if (i === undefined) saida.push(pilha.pop()!);
      else if (!usada[i]) { usada[i] = true; pilha.push(arestas[i][0] === a ? arestas[i][1] : arestas[i][0]); }
    }
    return saida.map((k) => g.pontos[k]);
  };
  if (impares.length === 2) return [andar(impares[0])];
  // Volta fechada: dá para entrar por qualquer lugar dela.
  const passo = Math.max(1, Math.ceil(n / JEITOS_DA_VOLTA));
  return Array.from({ length: Math.ceil(n / passo) }, (_, i) => andar(i * passo));
}

/**
 * `fazer` = ruas com pacote; `mapa` = todas as linhas por onde dá para andar; `soltas` = as desenhadas à mão.
 * `primeira` = a rua por onde a pessoa quer começar (sem ela, começa por onde a volta fica menor).
 */
export function montarRoteiro(fazer: readonly RuaDoMapa[], mapa: readonly (readonly Ponto[])[], soltas: ReadonlySet<readonly Ponto[]>, primeira?: string): Roteiro {
  if (fazer.length === 0) return { ordem: [], metros: 0, passos: [] };
  // Só a vizinhança importa: o resto do Caju deixaria o celular lento à toa.
  const todos = fazer.flatMap((r) => r.linhas.flat());
  const [x0, x1, y0, y1] = [Math.min(...todos.map((p) => p[0])) - 200, Math.max(...todos.map((p) => p[0])) + 200, Math.min(...todos.map((p) => p[1])) - 200, Math.max(...todos.map((p) => p[1])) + 200];
  const g = montarGrafo(mapa.filter((l) => l.some(([x, y]) => x >= x0 && x <= x1 && y >= y0 && y <= y1)), soltas);
  const jeitos: Jeito[] = [];
  fazer.forEach((r, rua) => {
    for (const t of trilhas(r)) {
      const [de, ate, i] = [t[0], t[t.length - 1], jeitos.length];
      if (chave(de) === chave(ate)) jeitos.push({ rua, de, ate, trilha: t, oposto: i });
      else jeitos.push({ rua, de, ate, trilha: t, oposto: i + 1 }, { rua, de: ate, ate: de, trilha: [...t].reverse(), oposto: i });
    }
  });
  const daSaida = jeitos.map((j) => distanciasDe(g, g.no(j.ate)));
  const c = jeitos.map((a, i) => Float64Array.from(jeitos, (b) => {
    if (a.rua === b.rua) return Infinity;
    const d = daSaida[i].d[g.no(b.de)];
    return Number.isFinite(d) ? d : distancia(a.ate, b.de) * FOLGA_SEM_LIGACAO;
  }));
  const fixa = primeira ? fazer.findIndex((r) => r.id === primeira) : -1;
  const n = fazer.length;
  const seq = n <= EXATO_ATE ? exata(n, jeitos, c, fixa) : aproximada(n, jeitos, c, fixa);

  const trecho = (a: number, b: number): Ponto[] => {
    const alvo = g.no(jeitos[b].de);
    if (!Number.isFinite(daSaida[a].d[alvo])) return [jeitos[a].ate, jeitos[b].de];
    const volta: Ponto[] = [];
    for (let i = alvo; i >= 0; i = daSaida[a].veio[i]) volta.push(g.pontos[i]);
    return volta.reverse();
  };
  const passos = seq.map((s, i) => ({ id: fazer[jeitos[s].rua].id, ir: i === 0 ? [] : trecho(seq[i - 1], s), dentro: jeitos[s].trilha }));
  const metros = seq.reduce((m, s, i) => m + comprimento(jeitos[s].trilha) + (i ? c[seq[i - 1]][s] : 0), 0);
  return { ordem: passos.map((p) => p.id), metros: Math.round(metros), passos };
}

function exata(n: number, jeitos: readonly Jeito[], c: Float64Array[], fixa: number): number[] {
  const L = jeitos.length;
  const bit = jeitos.map((j) => 1 << j.rua);
  const melhor = new Float64Array((1 << n) * L).fill(Infinity);
  const veio = new Int16Array((1 << n) * L).fill(-1);
  for (let s = 0; s < L; s++) if (fixa < 0 || jeitos[s].rua === fixa) melhor[bit[s] * L + s] = 0;
  for (let m = 1; m < 1 << n; m++) for (let a = 0; a < L; a++) {
    const x = melhor[m * L + a];
    if (x === Infinity) continue;
    for (let b = 0; b < L; b++) {
      if (m & bit[b]) continue;
      const k = (m | bit[b]) * L + b;
      if (x + c[a][b] < melhor[k]) { melhor[k] = x + c[a][b]; veio[k] = a; }
    }
  }
  let m = (1 << n) - 1;
  let s = 0;
  for (let k = 1; k < L; k++) if (melhor[m * L + k] < melhor[m * L + s]) s = k;
  const seq: number[] = [];
  while (s >= 0) { seq.push(s); const a = veio[m * L + s]; m &= ~bit[s]; s = a; }
  return seq.reverse();
}

/** Vizinho mais perto a partir de cada começo, e depois vira e muda pedaços de lugar enquanto encurtar. */
function aproximada(n: number, jeitos: readonly Jeito[], c: Float64Array[], fixa: number): number[] {
  const total = (s: number[]) => s.reduce((t, x, i) => t + (i ? c[s[i - 1]][x] : 0), 0);
  let vencedora: number[] = [];
  let menor = Infinity;
  for (let ini = 0; ini < jeitos.length; ini++) {
    if (fixa >= 0 && jeitos[ini].rua !== fixa) continue;
    let seq = [ini];
    const feitas = new Set([jeitos[ini].rua]);
    while (seq.length < n) {
      const a = seq[seq.length - 1];
      let b = -1;
      for (let s = 0; s < jeitos.length; s++) if (!feitas.has(jeitos[s].rua) && (b < 0 || c[a][s] < c[a][b])) b = s;
      seq.push(b);
      feitas.add(jeitos[b].rua);
    }
    let atual = total(seq);
    for (let mudou = true; mudou;) {
      mudou = false;
      const tentar = (nova: number[]) => {
        if (fixa >= 0 && jeitos[nova[0]].rua !== fixa) return;
        const t = total(nova);
        if (t < atual - 0.01) { seq = nova; atual = t; mudou = true; }
      };
      for (let i = 0; i < n; i++) for (let j = i; j < n; j++) tentar([...seq.slice(0, i), ...seq.slice(i, j + 1).reverse().map((s) => jeitos[s].oposto), ...seq.slice(j + 1)]);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        if (i === j) continue;
        const resto = seq.filter((_, k) => k !== i);
        tentar([...resto.slice(0, j), seq[i], ...resto.slice(j)]);
      }
    }
    if (atual < menor) [menor, vencedora] = [atual, seq];
  }
  return vencedora;
}
