/** Contas do leitor: do mapa de "aqui tem letra" para as caixas de texto, e das notas de cada letra para a palavra. Puro. */
export interface Ponto {
  x: number;
  y: number;
}

/** Caixa inclinada: centro, comprimento, altura e ângulo (radianos). */
export interface Caixa {
  cx: number;
  cy: number;
  larg: number;
  alt: number;
  ang: number;
}

/** Contorno de fora (cadeia monótona de Andrew). */
function contorno(p: Ponto[]): Ponto[] {
  const s = [...p].sort((a, b) => a.x - b.x || a.y - b.y);
  if (s.length < 3) return s;
  const lado = (o: Ponto, a: Ponto, b: Ponto) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const meia = (lista: Ponto[]) => {
    const r: Ponto[] = [];
    for (const q of lista) {
      while (r.length >= 2 && lado(r[r.length - 2], r[r.length - 1], q) <= 0) r.pop();
      r.push(q);
    }
    r.pop();
    return r;
  };
  return [...meia(s), ...meia(s.reverse())];
}

/** Menor caixa inclinada que cobre os pontos, deitada (a letra corre na largura). */
export function menorCaixa(pontos: Ponto[]): Caixa | null {
  const c = contorno(pontos);
  if (c.length < 3) return null;
  let melhor: Caixa | null = null;
  let menor = Infinity;
  for (let i = 0; i < c.length; i++) {
    const a = c[i];
    const b = c[(i + 1) % c.length];
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    const cos = Math.cos(ang);
    const sen = Math.sin(ang);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of c) {
      const u = p.x * cos + p.y * sen;
      const v = -p.x * sen + p.y * cos;
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
    }
    const area = (x1 - x0) * (y1 - y0);
    if (area >= menor) continue;
    menor = area;
    const u = (x0 + x1) / 2;
    const v = (y0 + y1) / 2;
    let larg = x1 - x0;
    let alt = y1 - y0;
    // A foto já chega em pé: o ângulo que interessa é o pequeno.
    while (ang > Math.PI / 4) { ang -= Math.PI / 2; [larg, alt] = [alt, larg]; }
    while (ang < -Math.PI / 4) { ang += Math.PI / 2; [larg, alt] = [alt, larg]; }
    melhor = { cx: u * cos - v * sen, cy: u * sen + v * cos, larg, alt, ang };
  }
  return melhor;
}

/** Ilhas do mapa viram caixas de texto (regras do detector: corte 0,3, nota 0,6, folga 1,5). */
export function caixasDoMapa(mapa: Float32Array, l: number, a: number, op = { corte: 0.3, nota: 0.6, folga: 1.5 }): Caixa[] {
  const visto = new Uint8Array(l * a);
  const fila = new Int32Array(l * a);
  const caixas: Caixa[] = [];
  for (let inicio = 0; inicio < mapa.length; inicio++) {
    if (visto[inicio] || mapa[inicio] <= op.corte) continue;
    let topo = 0;
    let fim = 0;
    let soma = 0;
    fila[fim++] = inicio;
    visto[inicio] = 1;
    const borda: Ponto[] = [];
    while (topo < fim) {
      const i = fila[topo++];
      const x = i % l;
      const y = (i / l) | 0;
      soma += mapa[i];
      let dentro = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= l || ny >= a) continue;
        const j = ny * l + nx;
        if (mapa[j] <= op.corte) continue;
        dentro++;
        if (!visto[j]) {
          visto[j] = 1;
          fila[fim++] = j;
        }
      }
      if (dentro < 4) borda.push({ x, y });
    }
    if (fim < 12 || soma / fim < op.nota) continue;
    const c = menorCaixa(borda);
    if (!c || Math.min(c.larg, c.alt) < 3) continue;
    const f = (c.larg * c.alt * op.folga) / (2 * (c.larg + c.alt));
    caixas.push({ ...c, larg: c.larg + 2 * f, alt: c.alt + 2 * f });
  }
  return caixas;
}

/** Junta as letras repetidas e tira os vazios (CTC). `notas` = [passos × (letras + 1)], a posição 0 é o vazio. */
export function juntarLetras(notas: Float32Array, passos: number, letras: string[]): { texto: string; nota: number } {
  const n = letras.length + 1;
  let texto = '';
  let soma = 0;
  let quantas = 0;
  let antes = 0;
  for (let p = 0; p < passos; p++) {
    let melhor = 0;
    for (let k = 1; k < n; k++) if (notas[p * n + k] > notas[p * n + melhor]) melhor = k;
    if (melhor !== 0 && melhor !== antes) {
      texto += letras[melhor - 1];
      soma += notas[p * n + melhor];
      quantas++;
    }
    antes = melhor;
  }
  return { texto: texto.trim(), nota: quantas ? soma / quantas : 0 };
}
