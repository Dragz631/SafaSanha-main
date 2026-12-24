/**
 * O QUE ESTÁ ESCRITO NA ETIQUETA. Puro: recebe os códigos e as linhas lidas e devolve o que dá para saber.
 *
 * Cada transportadora arruma a etiqueta de um jeito, mas o ajudante trabalha sempre nas mesmas ruas. Então a busca começa
 * pela RUA que o Street já conhece; o número vem logo depois dela e o nome, logo acima. Só quando nenhuma rua conhecida
 * aparece é que vale o texto depois de "destinatário". O que ficar em dúvida volta vazio: vazio a pessoa completa, errado
 * ela não percebe.
 */
import { idLogradouro, partesDoLogradouro } from '../domain/logradouro';
import { chaveTexto, limparEspacos } from '../domain/texto';

export interface CodigoLido {
  formato: string;
  texto: string;
}
export interface LinhaLida {
  texto: string;
  nota: number;
  x: number;
  y: number;
  larg: number;
  alt: number;
}

/** Os mesmos nomes que o HUB usa. */
export type Transportadora = 'jtexpress' | 'anjun' | 'jadlog' | 'correios' | 'outra';
export const NOME_DA_TRANSPORTADORA: Record<Transportadora, string> = { jtexpress: 'J&T', anjun: 'Anjun', jadlog: 'Jadlog', correios: 'Correios', outra: 'Outra' };

/** O código de rastreio entre todos os que aparecem na etiqueta (nota fiscal e links ficam de fora). */
export function escolherCodigo(codigos: CodigoLido[]): { codigo: string; transportadora: Transportadora } | null {
  const lidos = codigos.map((c) => {
    // A Jadlog põe "remessa$cep" no QR.
    const jad = c.texto.match(/^(\d{11,16})\$\d*(\d{8})/);
    return jad ? { codigo: jad[1], jad: true } : { codigo: c.texto.replace(/\s+/g, '').toUpperCase(), jad: false };
  });
  const regras: Array<[Transportadora, (x: (typeof lidos)[number]) => boolean]> = [
    // A do Kwai traz os dois (KW no quadrado, AJ impresso): vale sempre o KW, para o mesmo pacote nunca ter dois nomes.
    ['anjun', (x) => /^KW\d{8,16}BR$/.test(x.codigo)],
    ['anjun', (x) => /^AJ\d{10,18}$/.test(x.codigo)],
    ['jtexpress', (x) => /^888\d{12}$/.test(x.codigo)],
    // Só com o código de barras a Jadlog é um número de 14 dígitos: tem que dar o mesmo pacote que o QR.
    ['jadlog', (x) => x.jad || /^\d{14}$/.test(x.codigo)],
    ['correios', (x) => /^[A-Z]{2}\d{9}BR$/.test(x.codigo)],
    ['outra', (x) => /^(?=.*\d)[A-Z0-9-]{8,30}$/.test(x.codigo)],
  ];
  for (const [transportadora, serve] of regras) {
    const achado = lidos.find(serve);
    if (achado) return { codigo: achado.codigo, transportadora };
  }
  return null;
}

export interface EnderecoLido {
  nome: string;
  rua: string;
  numero: string;
  complemento: string;
  cep: string;
  /** A rua é uma que o Street já conhece (e não só um texto com cara de rua). */
  ruaConhecida: boolean;
}

interface Palavra {
  t: string;
  i: number;
  f: number;
}
const palavras = (s: string): Palavra[] => [...s.matchAll(/[\p{L}\d]+/gu)].map((m) => ({ t: chaveTexto(m[0]), i: m.index, f: m.index + m[0].length }));

function distancia(a: string, b: string): number {
  let antes = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const linha = [i];
    for (let j = 1; j <= b.length; j++) linha[j] = Math.min(antes[j] + 1, linha[j - 1] + 1, antes[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    antes = linha;
  }
  return antes[b.length];
}

/** Onde o nome da rua aparece no texto. Nome curto ("Rua B") só vale inteiro; nome longo aceita uma letra trocada a cada sete. */
function ondeEsta(texto: Palavra[], rua: string): { i: number; f: number; letras: number }[] {
  const { nucleo } = partesDoLogradouro(idLogradouro(rua));
  const curto = nucleo.replace(/ /g, '').length < 6;
  const alvo = (curto ? idLogradouro(rua) : nucleo).split(' ');
  const junto = alvo.join('');
  const r: { i: number; f: number; letras: number }[] = [];
  for (let k = 0; k + alvo.length <= texto.length; k++) {
    const janela = texto.slice(k, k + alvo.length);
    const lido = janela.map((p, n) => (curto && n === 0 && p.t === 'r' ? 'rua' : p.t)).join('');
    // "Rua J" pode ser o começo cortado de outra rua: só vale se depois vier o número ou nada.
    const seguinte = texto[k + alvo.length]?.t;
    if (curto && seguinte && !/^(\d|n$|no$|s$|sn$|casa|caju|lote|quadra)/.test(seguinte)) continue;
    if (lido === junto || (!curto && Math.abs(lido.length - junto.length) <= 2 && distancia(lido, junto) <= Math.floor(junto.length / 7))) {
      r.push({ i: janela[0].i, f: janela[janela.length - 1].f, letras: junto.length });
    }
  }
  return r;
}

const ROTULO = /^(remetente|destinat|estinat|endereco|cep\b|pedido|order|service|emiss|data\b|recebedor|assinatura|document|danfe|serie|saida|nome$|sku|volume|peso|bairro|rj\b|rj ?w)/;
const CIDADE = /[\s,/-]*(\bcaju\b|\bc\s?aju\b|rio de jane?[il]ro|\bcep\b|\b\d{5}-?\d{3}\b|\/\s?rj\b).*$/i;
const NUMERO = /^[\s,.:/ºn°-]*?(\d{1,5}\s?[a-z]?\b|s\/?n\b)(?![-\d])/i;

const bonito = (s: string) =>
  limparEspacos(s).replace(/\p{L}+/gu, (p, i: number) => (i > 0 && /^(de|da|do|das|dos|e)$/i.test(p) ? p.toLowerCase() : /\d/.test(p) || /^(xiii|bl|ap)$/i.test(p) ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1).toLowerCase()));
const limparNumero = (s: string) => (/^s/i.test(s) ? 'S/N' : s.replace(/\s+/g, '').toUpperCase());

/** Só o lado de quem recebe: o bloco do remetente sai, esteja embaixo (quase sempre) ou em cima. */
function ladoDeQuemRecebe(linhas: LinhaLida[]): LinhaLida[] {
  const l = [...linhas].sort((a, b) => a.y - b.y);
  const remetente = l.find((x) => /^-?(remetente|rementente|shipper|sender)\b/.test(chaveTexto(x.texto)));
  if (!remetente) return l;
  const destino = l.find((x) => /^d?estinat/.test(chaveTexto(x.texto)));
  return destino && destino.y > remetente.y ? l.filter((x) => x.y >= destino.y || x.y < remetente.y) : l.filter((x) => x.y < remetente.y);
}

export function interpretarEtiqueta(linhas: LinhaLida[], ruas: readonly string[]): EnderecoLido {
  const l = ladoDeQuemRecebe(linhas);
  // O texto do mesmo bloco começa quase na mesma margem.
  const mesmaMargem = (a: LinhaLida, b: LinhaLida) => Math.abs(a.x - b.x) < Math.max(a.alt, b.alt) * 1.6;
  const cep = l.map((x) => x.texto.match(/(?:^|\D)(\d{5})-?(\d{3})(?!\d)/)).find(Boolean);
  const vazio: EnderecoLido = { nome: '', rua: '', numero: '', complemento: '', cep: cep ? cep[1] + cep[2] : '', ruaConhecida: false };

  const candidatas = l
    .map((linha) => ({ linha, p: palavras(linha.texto) }))
    .flatMap(({ linha, p }) => ruas.flatMap((rua) => ondeEsta(p, rua).slice(0, 1).map((o) => ({ linha, rua, letras: o.letras }))))
    .sort((a, b) => b.letras - a.letras || a.linha.y - b.linha.y);
  const conhecida = candidatas[0];
  const solta = conhecida ? undefined : l.find((x) => /^(endere[cç]o:?\s*)?(rua|r\.|av\.?|avenida|travessa|tv\.?|beco|praia|estrada|pra[cç]a|vila)\s+\p{L}{2}/iu.test(x.texto));
  const linhaDaRua = conhecida?.linha ?? solta;

  if (!linhaDaRua) {
    // Sem rua (linha cortada ou apagada): pelo menos o nome, que vem logo depois de "destinatário".
    const rotulo = l.find((x) => /^d?estinat/.test(chaveTexto(x.texto)));
    const nome = rotulo && l.find((x) => x.y > rotulo.y + rotulo.alt * 0.5 && x.y < rotulo.y + rotulo.alt * 5 && Math.abs(x.x - rotulo.x) < rotulo.alt * 4 && pareceNome(x.texto));
    return { ...vazio, nome: nome ? bonito(nome.texto) : '' };
  }

  const bloco = l.filter((x) => x.y >= linhaDaRua.y - 1 && x.y < linhaDaRua.y + linhaDaRua.alt * 5 && mesmaMargem(x, linhaDaRua));
  const texto = bloco.map((x) => x.texto).join(' ');
  let rua = conhecida?.rua ?? '';
  let numero = '';
  let resto = '';
  if (conhecida) {
    const onde = ondeEsta(palavras(texto), conhecida.rua);
    for (const o of onde) {
      const m = texto.slice(o.f).match(NUMERO);
      if (!m) continue;
      numero = m[1];
      resto = texto.slice(o.f + m[0].length);
      break;
    }
    if (!numero) {
      // "Rua Carlos Seidl Empresa Tal" numa linha e "398" sozinho na de baixo.
      const sozinho = bloco.find((x) => x !== linhaDaRua && /^(\d{1,5}\s?[a-z]?|s\/?n)$/i.test(x.texto.trim()));
      const na = ondeEsta(palavras(linhaDaRua.texto), conhecida.rua)[0];
      if (sozinho) numero = sozinho.texto.trim();
      resto = na ? linhaDaRua.texto.slice(na.f) : '';
    }
  } else {
    const m = texto.replace(/^endere[cç]o:?\s*/i, '').match(/^(.*?\p{L})[\s,.ºn°-]+(\d{1,5}\s?[a-z]?\b|s\/?n\b)(.*)$/iu);
    rua = bonito(m ? m[1] : linhaDaRua.texto.replace(CIDADE, ''));
    numero = m?.[2] ?? '';
    resto = m?.[3] ?? '';
  }
  const complemento = limparEspacos(resto.replace(CIDADE, '').replace(/^[\s,./-]+|[\s,./-]+$/g, ''));
  const nome = l
    .filter((x) => x.y + x.alt / 2 < linhaDaRua.y && x.y > linhaDaRua.y - linhaDaRua.alt * 5 && mesmaMargem(x, linhaDaRua) && pareceNome(x.texto))
    .at(-1);
  return {
    ...vazio, rua, ruaConhecida: !!conhecida, numero: numero ? limparNumero(numero) : '',
    // "Casa" sozinho não diz qual casa: não ajuda ninguém a achar a porta.
    complemento: /^casa$/i.test(complemento) || complemento.length > 60 ? '' : bonito(complemento),
    nome: nome ? bonito(nome.texto) : '',
  };
}

/** Pelo menos duas palavras de letras, e não um rótulo da etiqueta. */
function pareceNome(t: string): boolean {
  const k = chaveTexto(t);
  return !ROTULO.test(k) && !/\d/.test(t) && k.split(' ').filter((p) => p.length > 1).length >= 2;
}
