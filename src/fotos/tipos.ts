/** FOTO DA ENTREGA — a prova que vai para a Esteira do HUB. Regras puras (sem tela, sem banco, sem rede). */
import type { DeliveryData } from '../types';

/** pacote = a etiqueta; local = onde o pacote ficou; entrada = porta/número da casa (extra, ajuda na acareação). */
export type TipoFoto = 'pacote' | 'local' | 'entrada';

export type EstadoFoto =
  | 'rascunho' // tirada, mas a entrega ainda não foi concluída
  | 'na_fila' // pronta para ir; vai sozinha quando der
  | 'enviada'
  | 'recusada'; // o HUB disse que não serve (e disse por quê)

export interface FotoGuardada {
  id: string;
  ajudanteId: string;
  /** Ids no HUB dos pacotes que esta foto prova. Diminui conforme o HUB vai aceitando. */
  pacotes: string[];
  /** Todos os pacotes da foto, desde o começo (para a tela saber de quem ela é). */
  deQuem: string[];
  tipos: TipoFoto[];
  /** O arquivo; some depois de enviada (o celular não precisa guardar). */
  arquivo: Blob | null;
  tiradaEm: string;
  estado: EstadoFoto;
  tentativas: number;
  proximaEm: number;
  aviso: string | null;
}

/** O que o HUB respondeu, pacote por pacote. */
export interface RespostaDaFoto {
  aceitos: string[];
  esperando: string[];
  recusados: { pacoteId: string; codigo: string; mensagem: string }[];
}

/** Espera crescente: 15 s, 30 s, 1 min… até 5 min. Internet de rua volta sozinha; insistir demais gasta bateria. */
export const esperaDaTentativa = (tentativas: number) => Math.min(5 * 60_000, 15_000 * 2 ** Math.max(0, tentativas - 1));

/** Aplica a resposta do HUB. Um pacote recusado ou ainda esperando não segura os outros. */
export function depoisDaResposta(f: FotoGuardada, r: RespostaDaFoto, agora: number): FotoGuardada {
  const recusa = r.recusados[0]?.mensagem ?? null;
  if (r.esperando.length > 0) return { ...f, pacotes: r.esperando, tentativas: f.tentativas + 1, proximaEm: agora + 15_000, aviso: null };
  if (r.aceitos.length === 0 && recusa) return { ...f, estado: 'recusada', aviso: recusa };
  return { ...f, estado: 'enviada', pacotes: [], arquivo: null, aviso: recusa };
}

/** Falhou no caminho (sem internet, HUB fora): a foto continua guardada e tenta mais tarde. */
export function depoisDaFalha(f: FotoGuardada, e: { status: number; mensagem: string }, agora: number): FotoGuardada {
  // 400 = a foto não serve e nunca vai servir. O resto (rede, 401, 409, 5xx) passa.
  if (e.status === 400) return { ...f, estado: 'recusada', aviso: e.mensagem };
  const tentativas = f.tentativas + 1;
  return { ...f, tentativas, proximaEm: agora + esperaDaTentativa(tentativas), aviso: e.status === 0 ? 'Sem contato com o HUB: a foto está guardada aqui' : e.mensagem };
}

export interface ProvaNoCelular {
  tem: Record<TipoFoto, boolean>;
  /** Tem a do pacote e a do local: a baixa já pode ser dada. */
  completa: boolean;
  /** Alguma ainda não chegou no HUB. */
  indo: boolean;
  recusada: string | null;
}

/** Como está a prova de um pacote, olhando as fotos guardadas neste celular. */
export function provaDoPacote(fotos: FotoGuardada[], pacoteHubId: string): ProvaNoCelular {
  const minhas = fotos.filter((f) => f.deQuem.includes(pacoteHubId));
  const boas = minhas.filter((f) => f.estado !== 'recusada');
  const tem = { pacote: false, local: false, entrada: false };
  for (const f of boas) for (const t of f.tipos) tem[t] = true;
  return {
    tem,
    completa: tem.pacote && tem.local,
    indo: boas.some((f) => f.estado === 'na_fila' && (f.pacotes.includes(pacoteHubId) || f.pacotes.length === 0)),
    recusada: minhas.find((f) => f.estado === 'recusada')?.aviso ?? null,
  };
}

/**
 * Só pacote do HUB tem para onde mandar a foto. O que nasceu da etiqueta usa o id do celular até o HUB dar o dele
 * (`trocarPacote` na fila); com esse id a foto espera e não é enviada.
 */
export const idNoHub = (d: DeliveryData): string | null => d.hub?.pacote_id ?? (d.etiqueta && !d.etiqueta.recusa ? d.id_entrega : null);
export const donoDaFoto = (d: DeliveryData): string => d.hub?.ajudante_id ?? d.etiqueta!.ajudante_id;
export const idSoDoCelular = (id: string) => id.startsWith('del_');

/** Nitidez = o quanto as bordas são firmes (variância do Laplaciano) na parte do meio, em tons de cinza. */
export function nitidez(cinza: Uint8ClampedArray | Uint8Array, largura: number, altura: number): number {
  let soma = 0;
  let quadrados = 0;
  let n = 0;
  for (let y = 1; y < altura - 1; y++) {
    for (let x = 1; x < largura - 1; x++) {
      const i = y * largura + x;
      const l = cinza[i - 1] + cinza[i + 1] + cinza[i - largura] + cinza[i + largura] - 4 * cinza[i];
      soma += l;
      quadrados += l * l;
      n++;
    }
  }
  if (n === 0) return 0;
  const media = soma / n;
  return quadrados / n - media * media;
}

/** Abaixo disto a etiqueta quase sempre está ilegível. É só um aviso: quem decide é o ajudante. */
export const NITIDEZ_MINIMA = 45;
