import { describe, expect, it } from 'vitest';
import type { DeliveryData } from '../types';
import { ensurePackageTimeline } from '../utils/historyHelper';
import { aplicarEntrega, aplicarInsucesso, reabrirPacote } from './entrega';

const chegou = { id: 'c', timestamp: '2026-12-24T08:00:00.000Z', tipo: 'entrada_app' as const, titulo: 'Recebido na carga', descricao: 'Carga do HUB' };
const doHub = { id_entrega: 'p', codigo_pacote: '888', nome_destinatario: 'Bia', recebedor_tipo: 'proprio_morador', recebedor_detalhes: '', endereco_rua: 'Rua Carlos Seidl', foto_pacote_path: '', foto_local_path: '', data_hora: chegou.timestamp, status: 'aguardando_rua', historico_timeline: [chegou] } as DeliveryData;
const zé = { recebedor_tipo: 'portaria' as const, recebedor_detalhes: 'Portaria (Zé)' };
const tipos = (d: DeliveryData) => ensurePackageTimeline(d).map((e) => e.tipo);

describe('linha do tempo do pacote (acareação)', () => {
  it('guarda a tentativa que não deu, a volta e a entrega, na ordem', () => {
    const d = aplicarEntrega(reabrirPacote(aplicarInsucesso(doHub, 'Morador ausente', '2026-12-24T09:00:00.000Z'), '2026-12-24T10:00:00.000Z'), zé, '2026-12-24T11:00:00.000Z');
    expect(tipos(d)).toEqual(['entrada_app', 'tentativa_insucesso', 'em_rota', 'entrega_concluida']);
    expect(ensurePackageTimeline(d).at(-1)).toMatchObject({ timestamp: '2026-12-24T11:00:00.000Z', descricao: 'Recebido por: Portaria (Zé).' });
  });
  it('corrigir quem recebeu troca a linha, sem duplicar a entrega', () => {
    const d = aplicarEntrega(doHub, zé, '2026-12-24T11:00:00.000Z');
    const c = aplicarEntrega(d, { recebedor_tipo: 'vizinho', recebedor_detalhes: 'Vizinho (12)' }, d.data_hora_entrega!);
    expect(tipos(c)).toEqual(['entrada_app', 'entrega_concluida']);
    expect(ensurePackageTimeline(c).at(-1)?.descricao).toContain('Vizinho (12)');
  });
  it('pacote entregue antes da correção também mostra a entrega', () => {
    const antigo = { ...doHub, status: 'entregue', data_hora_entrega: '2026-12-20T11:00:00.000Z', recebedor_detalhes: 'Bia' } as DeliveryData;
    expect(tipos(antigo)).toEqual(['entrada_app', 'entrega_concluida']);
    expect(ensurePackageTimeline(antigo)[1].timestamp).toBe('2026-12-20T11:00:00.000Z');
  });
});
