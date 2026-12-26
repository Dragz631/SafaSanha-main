/**
 * OS BYTES DA FOTO. No Safari do iPhone, um Blob relido do IndexedDB (depois de fechar e abrir o app) pode aparecer na
 * tela e mesmo assim não subir: o envio falha antes de sair do celular. Por isso a foto é guardada e enviada como bytes,
 * e a que já estava guardada do jeito antigo é recuperada pelo caminho que funcionar.
 */
export class FotoIlegivel extends Error {
  /** 400 = insistir não adianta: a fila para e pede outra foto. */
  readonly status = 400;
  constructor() {
    super('O celular não conseguiu abrir esta foto guardada. Tire de novo');
  }
}

type Bytes = ArrayBuffer;

const comLeitor = (b: Blob) =>
  new Promise<Bytes>((ok, falha) => {
    const l = new FileReader();
    l.onload = () => ok(l.result as Bytes);
    l.onerror = () => falha(l.error);
    l.readAsArrayBuffer(b);
  });

/** Última saída: se o celular ainda mostra a foto, desenha e tira os bytes do desenho. */
async function redesenhar(b: Blob): Promise<Bytes> {
  const url = URL.createObjectURL(b);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    c.getContext('2d')!.drawImage(img, 0, 0);
    const novo = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', 0.8));
    if (!novo) throw new Error('sem desenho');
    return await novo.arrayBuffer();
  } finally {
    URL.revokeObjectURL(url);
  }
}

const noPrazo = <T>(p: Promise<T>, ms = 8000) => {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<T>((_, falha) => (t = setTimeout(() => falha(new Error('demorou')), ms)))]).finally(() => clearTimeout(t));
};

export async function bytesDaFoto(b: Blob): Promise<Bytes> {
  const caminhos: ((b: Blob) => Promise<Bytes>)[] = [(x) => x.arrayBuffer()];
  if (typeof FileReader !== 'undefined') caminhos.push(comLeitor);
  if (typeof document !== 'undefined') caminhos.push(redesenhar);
  for (const ler of caminhos) {
    try {
      const r = await noPrazo(ler(b));
      if (r.byteLength > 0) return r;
    } catch {
      // tenta o próximo caminho
    }
  }
  throw new FotoIlegivel();
}
