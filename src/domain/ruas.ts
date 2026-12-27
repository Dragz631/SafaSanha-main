/**
 * FONTE ÚNICA de "quais pacotes pertencem a esta rua" e "quantos pacotes há".
 * Antes existiam 5 implementações diferentes (com `includes` em substring), que geravam números
 * divergentes na mesma tela e faziam pacotes sem endereço aparecerem em TODAS as ruas.
 * Aqui a comparação é por igualdade da chave normalizada — nunca por substring.
 */
import type { DeliveryData } from '../types';
import { DAILY_STREET_CARDS, getManilhaSubStreet, isManilhaDelivery } from '../data/cajuStreets';
import { chaveTexto, limparEspacos } from './texto';

export function statusEntregue(d: Pick<DeliveryData, 'status'>): boolean {
  return d.status === 'entregue' || d.status === 'concluido';
}

export interface ContagemPacotes {
  total: number;
  entregues: number;
  insucessos: number;
  pendentes: number;
}

export function contarPacotes(lista: DeliveryData[]): ContagemPacotes {
  const entregues = lista.filter(statusEntregue).length;
  const insucessos = lista.filter((d) => d.status === 'insucesso').length;
  return { total: lista.length, entregues, insucessos, pendentes: lista.length - entregues - insucessos };
}

/** A aba "Manilha" agrupa várias sub-ruas; é a única área composta. */
export function ehAreaManilha(nomeRua: string): boolean {
  return chaveTexto(nomeRua).startsWith('manilha');
}

/** Nome da rua do pacote (sem a lógica da Manilha). Legado: cai para o 1º trecho do endereço completo. */
export function ruaBaseDoPacote(d: DeliveryData): string {
  return limparEspacos(d.endereco_rua || d.endereco_completo?.split(',')[0] || '');
}

/** Rua "real" onde o pacote está (na Manilha, a sub-rua). */
export function ruaRealDoPacote(d: DeliveryData): string {
  return isManilhaDelivery(d) ? getManilhaSubStreet(d) : ruaBaseDoPacote(d);
}

/** Nome da rua para separar e ordenar dentro de uma caixa: o que o HUB reconheceu, ou o que está escrito no pacote. */
export const ruaNaCaixa = (d: DeliveryData): string => d.hub?.rua_nome || ruaRealDoPacote(d);

export function pertenceARua(d: DeliveryData, rua: string): boolean {
  const chave = chaveTexto(rua);
  if (!chave) return false;
  if (d.hub?.revisar_rua) return false; // rua não reconhecida: aguarda revisão (painel do HUB), não entra em card nenhum
  if (d.rua_operacional) return chaveTexto(d.rua_operacional) === chave; // encaixe decidido (HUB ou revisão)
  if (ehAreaManilha(rua)) return isManilhaDelivery(d);
  if (isManilhaDelivery(d)) return false;
  return chaveTexto(ruaBaseDoPacote(d)) === chave;
}

export function pacotesDaRua(lista: DeliveryData[], rua: string): DeliveryData[] {
  return lista.filter((d) => pertenceARua(d, rua));
}

/** Pacotes que não pertencem a nenhuma rua (dados inconsistentes) — nunca contam para uma rua. */
export function pacotesSemRua(lista: DeliveryData[]): DeliveryData[] {
  return lista.filter((d) => !d.hub?.revisar_rua && !d.rua_operacional && !isManilhaDelivery(d) && !chaveTexto(ruaBaseDoPacote(d)));
}

/** Pacotes do HUB cuja rua o Street não reconheceu (aguardando revisão). */
export function pacotesEmRevisaoDeRua(lista: DeliveryData[]): DeliveryData[] {
  return lista.filter((d) => !!d.hub?.revisar_rua);
}

/**
 * ROTAS DO DIA: os cards que o ajudante realmente tem (ruas/caixas com pacote + Manilha, se houver).
 * Ordem: primeiro os cards fixos do Street (na ordem deles), depois os demais (ex.: caixas novas do HUB).
 */
export function rotasDoDia(lista: DeliveryData[]): string[] {
  const nomes = ruasDosPacotes(lista);
  if (lista.some((d) => !d.hub?.revisar_rua && !d.rua_operacional && isManilhaDelivery(d))) nomes.push('Manilha');
  const posicao = (n: string) => {
    const i = DAILY_STREET_CARDS.findIndex((c) => chaveTexto(c.streetName) === chaveTexto(n));
    return i < 0 ? DAILY_STREET_CARDS.length : i;
  };
  return nomes.sort((a, b) => posicao(a) - posicao(b) || a.localeCompare(b, 'pt-BR'));
}

/** Cards que nasceram de CAIXAS do HUB e não são um dos cards fixos do Street (aparecem na grade do seletor). */
export function cardsDeCaixa(lista: DeliveryData[]): string[] {
  const fixos = new Set(DAILY_STREET_CARDS.map((c) => chaveTexto(c.streetName)));
  const mapa = new Map<string, string>();
  for (const d of lista) {
    if (!d.hub?.caixa || !d.rua_operacional || d.hub.revisar_rua) continue;
    const k = chaveTexto(d.rua_operacional);
    if (!fixos.has(k) && !mapa.has(k)) mapa.set(k, d.rua_operacional);
  }
  return Array.from(mapa.values());
}

/** Ruas presentes nos pacotes (exceto Manilha), sem duplicar por caixa/acento. */
export function ruasDosPacotes(lista: DeliveryData[]): string[] {
  const mapa = new Map<string, string>();
  for (const d of lista) {
    if (d.hub?.revisar_rua) continue; // não cria card para rua não reconhecida
    if (!d.rua_operacional && isManilhaDelivery(d)) continue;
    const nome = d.rua_operacional || ruaBaseDoPacote(d);
    const chave = chaveTexto(nome);
    if (chave && !mapa.has(chave)) mapa.set(chave, nome);
  }
  return Array.from(mapa.values());
}
