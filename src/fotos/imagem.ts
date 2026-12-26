/** Do quadro da câmera (ou de um arquivo) para a foto que viaja: menor, em pé, e com a nota de nitidez. */
import { nitidez } from './tipos';

/** Lado maior e qualidade medidos com foto de verdade: ~140 KB, com a etiqueta legível. */
const LADO_MAIOR = 1280;
const QUALIDADE = 0.72;

export interface FotoPronta {
  arquivo: Blob;
  nitidez: number;
}

type Fonte = HTMLVideoElement | ImageBitmap;
const tamanho = (f: Fonte) => (f instanceof HTMLVideoElement ? { l: f.videoWidth, a: f.videoHeight } : { l: f.width, a: f.height });

export async function prepararFoto(fonte: Fonte, lado = LADO_MAIOR): Promise<FotoPronta> {
  const { l, a } = tamanho(fonte);
  if (!l || !a) throw new Error('a câmera ainda não abriu');
  const escala = Math.min(1, lado / Math.max(l, a));
  const c = document.createElement('canvas');
  c.width = Math.round(l * escala);
  c.height = Math.round(a * escala);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('o celular não conseguiu preparar a foto');
  g.drawImage(fonte, 0, 0, c.width, c.height);
  // A nitidez é medida no miolo, onde fica a etiqueta (o fundo pode mesmo estar desfocado).
  const ml = Math.round(c.width * 0.6);
  const ma = Math.round(c.height * 0.5);
  const { data } = g.getImageData(Math.round((c.width - ml) / 2), Math.round((c.height - ma) / 2), ml, ma);
  const cinza = new Uint8ClampedArray(ml * ma);
  for (let i = 0; i < cinza.length; i++) cinza[i] = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;
  const arquivo = await new Promise<Blob>((ok, falha) => c.toBlob((b) => (b ? ok(b) : falha(new Error('o celular não conseguiu preparar a foto'))), 'image/jpeg', QUALIDADE));
  c.width = c.height = 0; // devolve a memória na hora: celular simples agradece
  return { arquivo, nitidez: nitidez(cinza, ml, ma) };
}

/** Foto vinda da câmera do sistema ou da galeria, já na orientação certa. */
export async function prepararArquivo(f: File, lado = LADO_MAIOR): Promise<FotoPronta> {
  const b = await createImageBitmap(f, { imageOrientation: 'from-image' }).catch(() => {
    throw new Error('o celular não abriu essa imagem, escolha outra');
  });
  try {
    return await prepararFoto(b, lado);
  } finally {
    b.close();
  }
}
