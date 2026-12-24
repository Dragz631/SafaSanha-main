/**
 * Transições de estado de um pacote (puras). Cada baixa grava:
 *  - o status correto (insucesso NUNCA vira "entregue");
 *  - QUEM efetivamente recebeu naquele momento;
 *  - os horários (entrada, último status, entrega) — base de auditoria;
 *  - as fotos (nunca descartadas por um registro antigo).
 */
import type { DeliveryData, DeliveryTimelineEvent, ReceiverType } from '../types';
import { ensurePackageTimeline } from '../utils/historyHelper';

export interface DadosEntrega {
  recebedor_tipo: ReceiverType;
  recebedor_detalhes: string;
  nome_destinatario?: string;
  foto_pacote_path?: string;
  foto_local_path?: string;
  /** O texto que o ajudante copiou e colou para o cliente (vai para o HUB junto com a baixa). */
  texto?: string;
}

/** Cada mudança vira uma linha com hora. Refazer o mesmo momento (corrigir quem recebeu) troca a linha, não duplica. */
function anotar(d: DeliveryData, tipo: DeliveryTimelineEvent['tipo'], titulo: string, descricao: string, agora: string): DeliveryTimelineEvent[] {
  return [
    ...ensurePackageTimeline(d).filter((e) => !(e.tipo === tipo && e.timestamp === agora)),
    { id: `evt_${tipo}_${agora}`, timestamp: agora, tipo, titulo, descricao },
  ];
}

export function aplicarEntrega(d: DeliveryData, dados: DadosEntrega, agora: string): DeliveryData {
  return {
    ...d,
    nome_destinatario: dados.nome_destinatario ?? d.nome_destinatario,
    status: 'entregue',
    recebedor_tipo: dados.recebedor_tipo,
    recebedor_detalhes: dados.recebedor_detalhes,
    foto_pacote_path: dados.foto_pacote_path || d.foto_pacote_path || '',
    foto_local_path: dados.foto_local_path || d.foto_local_path || '',
    motivo_insucesso: undefined,
    texto_registro: dados.texto ?? d.texto_registro,
    historico_timeline: anotar(d, 'entrega_concluida', 'Entregue', `Recebido por: ${dados.recebedor_detalhes || 'Morador'}.`, agora),
    data_hora_entrada: d.data_hora_entrada ?? d.data_hora,
    data_hora: agora,
    data_hora_entrega: agora,
  };
}

export function aplicarInsucesso(d: DeliveryData, motivo: string, agora: string, texto?: string): DeliveryData {
  return {
    ...d,
    status: 'insucesso',
    motivo_insucesso: motivo,
    texto_registro: texto ?? d.texto_registro,
    historico_timeline: anotar(d, 'tentativa_insucesso', 'Não deu para entregar', motivo, agora),
    data_hora_entrada: d.data_hora_entrada ?? d.data_hora,
    data_hora: agora,
    data_hora_entrega: undefined,
  };
}

export function reabrirPacote(d: DeliveryData, agora: string): DeliveryData {
  return {
    ...d,
    status: 'aguardando_rua',
    motivo_insucesso: undefined,
    historico_timeline: anotar(d, 'em_rota', 'Voltou para a rota', 'Vai tentar de novo.', agora),
    data_hora_entrada: d.data_hora_entrada ?? d.data_hora,
    data_hora: agora,
    data_hora_entrega: undefined,
  };
}
