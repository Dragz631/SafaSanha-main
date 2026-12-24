/**
 * LEITOR DE ETIQUETA, dentro do celular: nada sai do aparelho para ser lido e funciona sem internet (depois da 1ª vez).
 * 1º o código de barras (exato, ~0,1 s) e, atrás, o texto (PP-OCRv6 pequeno, Apache-2.0, só com as letras do português).
 */
import * as ort from 'onnxruntime-web/wasm';
import ortWasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import zxingWasm from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { type Caixa, caixasDoMapa, juntarLetras } from './linhas';
import type { CodigoLido, LinhaLida } from './interpretar';

export type Pedido = { id: number; tipo: 'codigo' | 'texto'; foto: Blob; giro?: number } | { id: number; tipo: 'aquecer' };
export type Resposta = { id: number; ok: true; codigos?: CodigoLido[]; giro?: number; linhas?: LinhaLida[]; ms?: number } | { id: number; ok: false; erro: string };

const VERSAO = 'leitor-1';
/** Guarda o leitor no celular: baixa uma vez só. */
async function buscar(url: string): Promise<ArrayBuffer> {
  const cofre = await caches?.open(VERSAO).catch(() => null);
  const guardado = await cofre?.match(url);
  if (guardado) return guardado.arrayBuffer();
  const r = await fetch(url);
  if (!r.ok) throw new Error(`o leitor não baixou (${r.status})`);
  await cofre?.put(url, r.clone()).catch(() => undefined);
  return r.arrayBuffer();
}

let codigosProntos: Promise<unknown> | null = null;
const prepararCodigos = () =>
  (codigosProntos ??= (async () => prepareZXingModule({ overrides: { wasmBinary: await buscar(zxingWasm) }, fireImmediately: true }))().catch((e) => {
    codigosProntos = null;
    throw e;
  }));

let motor: Promise<{ det: ort.InferenceSession; rec: ort.InferenceSession; letras: string[] }> | null = null;
const prepararTexto = () =>
  (motor ??= (async () => {
    const base = new URL('/leitor/', self.location.origin).href;
    const [wasm, det, rec, letras] = await Promise.all([buscar(ortWasm), buscar(`${base}det.onnx`), buscar(`${base}rec.onnx`), buscar(`${base}letras.json`)]);
    ort.env.wasm.wasmBinary = wasm;
    ort.env.wasm.numThreads = 1;
    const op: ort.InferenceSession.SessionOptions = { executionProviders: ['wasm'], graphOptimizationLevel: 'all' };
    return { det: await ort.InferenceSession.create(det, op), rec: await ort.InferenceSession.create(rec, op), letras: JSON.parse(new TextDecoder().decode(letras)) as string[] };
  })().catch((e) => {
    motor = null;
    throw e;
  }));

const tela = (l: number, a: number) => {
  const c = new OffscreenCanvas(l, a);
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  return { c, g };
};

async function lerCodigos(foto: Blob): Promise<{ codigos: CodigoLido[]; giro: number }> {
  await prepararCodigos();
  const b = await createImageBitmap(foto);
  const { g } = tela(b.width, b.height);
  g.drawImage(b, 0, 0);
  const achados = await readBarcodes(g.getImageData(0, 0, b.width, b.height), {
    tryHarder: true, tryRotate: true, tryInvert: false, maxNumberOfSymbols: 8,
    formats: ['Code128', 'Code39', 'ITF', 'QRCode', 'DataMatrix', 'PDF417'],
  });
  b.close();
  // O lado de cima do código diz para que lado a etiqueta está virada.
  const giros = achados.filter((x) => x.isValid).map((x) => ({ quad: x.format === 'QRCode' || x.format === 'DataMatrix', ang: Math.atan2(x.position.topRight.y - x.position.topLeft.y, x.position.topRight.x - x.position.topLeft.x) }));
  const giro = (giros.find((x) => x.quad) ?? giros[0])?.ang ?? 0;
  return { codigos: achados.filter((x) => x.isValid).map((x) => ({ formato: x.format, texto: x.text.trim() })), giro };
}

/** Letras maiores que isso não melhoram a leitura, só demoram. */
const LADO_DO_MAPA = 960;
const ALTURA_DA_LINHA = 48;

async function lerTexto(foto: Blob, giro: number): Promise<LinhaLida[]> {
  const { det, rec, letras } = await prepararTexto();
  const b = await createImageBitmap(foto);
  const cos = Math.abs(Math.cos(giro));
  const sen = Math.abs(Math.sin(giro));
  const L = Math.ceil(b.width * cos + b.height * sen);
  const A = Math.ceil(b.width * sen + b.height * cos);
  const pe = tela(L, A); // a foto em pé
  pe.g.fillStyle = '#777';
  pe.g.fillRect(0, 0, L, A);
  pe.g.translate(L / 2, A / 2);
  pe.g.rotate(-giro);
  pe.g.drawImage(b, -b.width / 2, -b.height / 2);
  b.close();

  const e = Math.min(1, LADO_DO_MAPA / Math.max(L, A));
  const l = Math.max(32, Math.round((L * e) / 32) * 32);
  const a = Math.max(32, Math.round((A * e) / 32) * 32);
  const peq = tela(l, a);
  peq.g.drawImage(pe.c, 0, 0, l, a);
  const px = peq.g.getImageData(0, 0, l, a).data;
  const x = new Float32Array(3 * l * a);
  const M = [0.485, 0.456, 0.406];
  const D = [0.229, 0.224, 0.225];
  for (let i = 0; i < l * a; i++) for (let c = 0; c < 3; c++) x[c * l * a + i] = (px[i * 4 + 2 - c] / 255 - M[c]) / D[c];
  const mapa = Object.values(await det.run({ x: new ort.Tensor('float32', x, [1, 3, a, l]) }))[0].data as Float32Array;
  const caixas = caixasDoMapa(mapa, l, a).map((k): Caixa => ({ cx: (k.cx * L) / l, cy: (k.cy * A) / a, larg: (k.larg * L) / l, alt: (k.alt * A) / a, ang: k.ang }));

  const linhas: LinhaLida[] = [];
  for (const k of caixas.sort((p, q) => p.cy - q.cy)) {
    if (k.alt > k.larg * 1.5) continue; // texto de pé (lateral da etiqueta) não interessa
    const w = Math.max(16, Math.min(1600, Math.ceil((k.larg / k.alt) * ALTURA_DA_LINHA)));
    const wt = Math.max(w, 160);
    const t = tela(w, ALTURA_DA_LINHA);
    t.g.scale(w / k.larg, ALTURA_DA_LINHA / k.alt);
    t.g.translate(k.larg / 2, k.alt / 2);
    t.g.rotate(-k.ang);
    t.g.drawImage(pe.c, -k.cx, -k.cy);
    const q = t.g.getImageData(0, 0, w, ALTURA_DA_LINHA).data;
    const y = new Float32Array(3 * ALTURA_DA_LINHA * wt);
    for (let j = 0; j < ALTURA_DA_LINHA; j++) for (let i = 0; i < w; i++) for (let c = 0; c < 3; c++) y[(c * ALTURA_DA_LINHA + j) * wt + i] = q[(j * w + i) * 4 + 2 - c] / 127.5 - 1;
    const s = Object.values(await rec.run({ x: new ort.Tensor('float32', y, [1, 3, ALTURA_DA_LINHA, wt]) }))[0];
    const r = juntarLetras(s.data as Float32Array, s.dims[1], letras);
    if (r.texto && r.nota > 0.5) linhas.push({ texto: r.texto, nota: r.nota, x: k.cx - k.larg / 2, y: k.cy - k.alt / 2, larg: k.larg, alt: k.alt });
  }
  return linhas;
}

let vez: Promise<unknown> = Promise.resolve();
self.onmessage = (ev: MessageEvent<Pedido>) => {
  const p = ev.data;
  const fazer = async () => {
    const t = performance.now();
    try {
      let r: Partial<Extract<Resposta, { ok: true }>> = {};
      if (p.tipo === 'aquecer') await Promise.all([prepararCodigos(), prepararTexto()]);
      else if (p.tipo === 'codigo') r = await lerCodigos(p.foto);
      else r = { linhas: await lerTexto(p.foto, p.giro ?? 0) };
      self.postMessage({ id: p.id, ok: true, ms: Math.round(performance.now() - t), ...r } satisfies Resposta);
    } catch (e) {
      self.postMessage({ id: p.id, ok: false, erro: (e as Error).message } satisfies Resposta);
    }
  };
  // Código de barras passa na frente: é ele que cria o card. O texto vai um de cada vez.
  if (p.tipo === 'codigo') void fazer();
  else vez = vez.then(fazer);
};
