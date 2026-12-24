/** Pacote que nasceu da foto da etiqueta: não duplica, não some e a entrega dele chega ao HUB. */
import { describe, expect, it } from 'vitest';
import { quemE } from '../rota/Etiqueta';
import type { DeliveryData } from '../types';
import { cadastrarPacote, montarPacote } from './cadastro';
import { type DocumentoCarga, detectarEventos, encerrarSessao, iniciarSessao, receberCarga, retiradosDaCarga } from './cargaHub';
import { memoriaVazia } from './memoria';

const AGORA = '2026-12-24T12:00:00.000Z';
const BIA = { id: 'bia', nome: 'Bia' };
const daEtiqueta = (extra: Partial<DeliveryData> = {}): DeliveryData => ({
  ...montarPacote({ rua: 'Rua Carlos Seidl', numero: '873', nome: 'Dona Rita', codigo: 'AJ000000000000001', origem: 'ocr_ai' }, AGORA),
  etiqueta: { transportadora: 'anjun', ajudante_id: 'bia' }, ...extra,
});
const HUB = { pacote_id: 'p1', transportadora: 'anjun', carga_id: 'c1', carga_codigo: 'C-1', ajudante_id: 'bia' };
const carga = (codigo = 'AJ000000000000001', transportadora = 'anjun') => ({
  carga: { id: 'c1', codigo: 'C-1', situacao: 'EM_ROTA' }, ajudante: BIA,
  pacotes: [{ hub_pacote_id: 'p1', transportadora, codigo, destinatario: 'Dona Rita', rua: 'Rua Carlos Seidl', rua_detalhe: '', numero: '873', complemento: '', bairro: '', cidade: '', uf: '', cep: '', destino_id: null }],
}) as unknown as DocumentoCarga;

describe('etiqueta e HUB', () => {
  it('a carga chega com o mesmo pacote antes do vínculo: não entra em dobro', () => {
    expect(receberCarga(memoriaVazia(), carga(), [daEtiqueta()], AGORA).novos).toHaveLength(0);
    expect(receberCarga(memoriaVazia(), carga('AJ000000000000009'), [daEtiqueta()], AGORA).novos).toHaveLength(1);
    expect(receberCarga(memoriaVazia(), carga(undefined, 'jadlog'), [daEtiqueta()], AGORA).novos).toHaveLength(1);
  });
  it('carga sem ele não tira da tela o que o HUB ainda não conhece', () => {
    expect(retiradosDaCarga({ ...carga(), pacotes: [] }, [daEtiqueta()]).remover).toEqual([]);
  });
  it('entregue antes de o HUB saber: o vínculo solta a entrega, uma vez só', () => {
    const antes = daEtiqueta({ status: 'entregue', data_hora_entrega: AGORA });
    const depois = { ...antes, etiqueta: undefined, hub: HUB };
    expect(detectarEventos([antes], [depois], 'bia')).toMatchObject([{ tipo: 'ENTREGA_REGISTRADA', hub_pacote_id: 'p1', codigo: 'AJ000000000000001' }]);
    expect(detectarEventos([depois], [depois], 'bia')).toEqual([]);
    expect(detectarEventos([daEtiqueta()], [{ ...daEtiqueta(), hub: HUB }], 'bia')).toHaveLength(0);
  });
  it('trocar de perfil guarda a etiqueta com quem fotografou', () => {
    const r = encerrarSessao(BIA, [daEtiqueta()], [], {});
    expect(r.deliveries).toEqual([]);
    expect(iniciarSessao(BIA, [], r.guardados).deliveries).toHaveLength(1);
    expect(() => iniciarSessao({ id: 'leo', nome: 'Leo' }, [daEtiqueta()], {})).toThrow();
  });
  it('nome conhecido em um endereço só completa o que a foto não leu; número diferente não', () => {
    const m = cadastrarPacote(memoriaVazia(), montarPacote({ rua: 'Rua Carlos Seidl', numero: '873', nome: 'Rita Fagundes' }, AGORA), AGORA).memoria;
    const lido = { nome: 'RITA FAGUNDES', rua: '', numero: '', complemento: '' };
    expect(quemE(m, ['Rua Carlos Seidl'], lido)).toMatchObject({ rua: 'Rua Carlos Seidl', numero: '873' });
    expect(quemE(m, ['Rua Carlos Seidl'], { ...lido, numero: '12' })).toBeNull();
    expect(quemE(m, ['Rua Carlos Seidl'], { ...lido, nome: 'Rita' })).toBeNull();
  });
});
