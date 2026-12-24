/**
 * UMA PARADA: um número da rua, com o que tem para entregar nele. Fechada é uma linha; aberta mostra a ação.
 * Dentro do número ficam os destinos (Loja ABC, Condomínio X…) e as unidades. Nada é escolhido sozinho quando há dúvida.
 */
import { useState } from 'react';
import type { GrupoDestino, GrupoNumero, PacotePendente } from '../domain/agrupamento';
import { ruaBaseDoPacote, statusEntregue } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import { SeloDaFoto } from '../fotos/FotosDaEntrega';
import type { DeliveryData } from '../types';
import { LinhaDoTempo } from './LinhaDoTempo';
import { Numero, Traco, plural } from './pecas';

export interface AcoesDaParada {
  onEntregar: (d: DeliveryData, modo: 'entrega' | 'insucesso') => void;
  onEntregarJuntos: (l: DeliveryData[]) => void;
  onCorrigir: (d: DeliveryData) => void;
  onExcluir: (d: DeliveryData) => void;
  onReabrir: (d: DeliveryData) => void;
  onConfirmarDestino: (d: DeliveryData, destinoId: string) => void;
}

const voltou = (p: DeliveryData) => p.status === 'insucesso';
const pendente = (p: DeliveryData) => !statusEntregue(p) && !voltou(p);
export const pacotesDoGrupo = (g: GrupoNumero) => [...g.destinos.flatMap((d) => d.pacotes), ...g.pendentes.map((p) => p.pacote)];
export const situacaoDoGrupo = (g: GrupoNumero): 'falta' | 'voltou' | 'feita' => {
  const t = pacotesDoGrupo(g);
  return t.some(pendente) ? 'falta' : t.some(voltou) ? 'voltou' : 'feita';
};
const nomeDe = (p: DeliveryData) => p.nome_destinatario || 'Morador';
const complementoDe = (p: DeliveryData) => p.complemento || p.endereco_complemento || '';
const hora = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '');

/** O que se faz com um pacote. */
function AcoesDoPacote({ p, a }: { p: DeliveryData; a: AcoesDaParada }) {
  const [historico, setHistorico] = useState(false);
  const [mais, setMais] = useState(false);
  const feito = statusEntregue(p);
  return (
    <>
      {feito ? (
        <div className="rt-botoes"><button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={() => a.onEntregar(p, 'entrega')}>Ver registro e fotos</button></div>
      ) : (
        <div className="rt-botoes">
          <button type="button" className="rt-forte" onClick={() => a.onEntregar(p, 'entrega')}><Traco d="camera" />Entregar</button>
          <button type="button" className="rt-fraco" onClick={() => a.onEntregar(p, 'insucesso')}>{voltou(p) ? 'Ver motivo' : 'Não deu'}</button>
        </div>
      )}
      <div className="rt-extras">
        <code>{p.codigo_pacote}</code>
        <button type="button" aria-expanded={mais} onClick={() => setMais(!mais)}>{mais ? 'Menos' : 'Mais'}</button>
      </div>
      {mais && (
        <div className="rt-extras">
          <button type="button" onClick={() => a.onCorrigir(p)}>Corrigir</button>
          {!pendente(p) && <button type="button" onClick={() => a.onReabrir(p)}>Reabrir</button>}
          <button type="button" onClick={() => setHistorico(true)}>Histórico</button>
          <button type="button" onClick={() => a.onExcluir(p)}>Tirar da lista</button>
        </div>
      )}
      {historico && <LinhaDoTempo p={p} onFechar={() => setHistorico(false)} />}
    </>
  );
}

/** `vez`: é o único que falta neste número, então já aparece aberto. */
function PacoteNaLista({ p, a, rotulo, vez }: { p: DeliveryData; a: AcoesDaParada; rotulo?: string; vez: boolean }) {
  const [escolha, setAberta] = useState<boolean | null>(null);
  const aberta = escolha ?? vez;
  const c = rotulo ?? complementoDe(p);
  return (
    <div className={`rt-pacote ${aberta ? 'aberta' : ''}`} data-testid="pacote">
      <button type="button" aria-expanded={aberta} onClick={() => setAberta(!aberta)}>
        <span className="rt-quem"><b>{nomeDe(p)}</b>{(c || !pendente(p)) && <span>{[c, statusEntregue(p) ? `entregue ${hora(p.data_hora_entrega || p.data_hora)}` : voltou(p) ? p.motivo_insucesso || 'não deu' : ''].filter(Boolean).join(' · ')}</span>}</span>
        <SeloDaFoto entrega={p} />
        <Traco d="desce" />
      </button>
      {aberta && <div><AcoesDoPacote p={p} a={a} /></div>}
    </div>
  );
}

function Destino({ d, a, mostrarSemNome, vez }: { d: GrupoDestino; a: AcoesDaParada; mostrarSemNome: boolean; vez?: string }) {
  const faltam = d.pacotes.filter(pendente);
  const titulo = d.contextoNome ?? (mostrarSemNome ? 'Endereço sem local informado' : null);
  return (
    <div className="rt-local" data-testid="destino">
      {titulo && <h3>{titulo}<span>{plural(d.pacotes.length, 'pacote')}</span></h3>}
      {/* Vila = casas diferentes no mesmo número: ali não se entrega tudo junto. */}
      {d.tipo !== 'vila' && faltam.length > 1 && <button type="button" className="rt-forte" onClick={() => a.onEntregarJuntos(d.pacotes)}><Traco d="camera" />Entregar os {faltam.length} juntos</button>}
      {d.unidades.map((u) => (
        <div key={u.chave} className="rt-local" style={{ border: 0, padding: 0 }} data-testid="unidade">
          {u.pacotes.length > 1 && <h3>{u.rotulo}<button type="button" className="rt-link" onClick={() => a.onEntregarJuntos(u.pacotes)}>Entregar os {u.pacotes.length} daqui</button></h3>}
          {u.pacotes.map((p) => <PacoteNaLista key={p.id_entrega} p={p} a={a} vez={vez === p.id_entrega} rotulo={u.rotulo} />)}
        </div>
      ))}
      {d.unidades.length > 0 && d.semUnidade.map((p) => <PacoteNaLista key={p.id_entrega} p={p} a={a} vez={vez === p.id_entrega} rotulo="Sem apto/casa: confirme com o morador" />)}
      {d.unidades.length === 0 && d.pacotes.map((p) => <PacoteNaLista key={p.id_entrega} p={p} a={a} vez={vez === p.id_entrega} />)}
    </div>
  );
}

function Duvida({ x, a }: { x: PacotePendente; a: AcoesDaParada }) {
  return (
    <div className="rt-duvida" data-testid="pendente-confirmacao">
      <p><b>{nomeDe(x.pacote)}</b>{complementoDe(x.pacote) && `, ${complementoDe(x.pacote)}`}. {x.motivo === 'sugestao' ? 'É para este local?' : 'Qual destes locais é o dele?'}</p>
      {x.candidatos.map((c) => <button key={c.id} type="button" className="rt-fraco" onClick={() => a.onConfirmarDestino(x.pacote, c.id)}>{c.contextoNome ?? 'O endereço sem local informado'}</button>)}
      {!x.candidatos.some((c) => c.id === x.novoDestinoId) && <button type="button" className="rt-fraco" onClick={() => a.onConfirmarDestino(x.pacote, x.novoDestinoId)}>É outro endereço</button>}
      <AcoesDoPacote p={x.pacote} a={a} />
    </div>
  );
}

export function Parada({ g, aberta, onAbrir, a }: { g: GrupoNumero; aberta: boolean; onAbrir: () => void; a: AcoesDaParada }) {
  const todos = pacotesDoGrupo(g);
  const situacao = situacaoDoGrupo(g);
  const vez = situacao === 'falta' ? todos.filter(pendente) : todos;
  const p = vez[0];
  const so = todos.length === 1 && g.pendentes.length === 0;
  const nomes = [...new Set(vez.map(nomeDe))];
  // Caixa de região (Quinta do Caju) junta várias ruas: o número sozinho não diz onde é.
  const rua = ruaBaseDoPacote(todos[0]);
  const mostrarRua = !!todos[0].rua_operacional && chaveTexto(rua) !== chaveTexto(todos[0].rua_operacional);
  const conhecido = g.destinos.length === 1 && g.destinos[0].conhecidoDeAntes;
  const detalhe = [
    mostrarRua ? rua : '',
    so ? complementoDe(p) : vez.length > 1 ? plural(vez.length, 'pacote') : complementoDe(p),
    situacao === 'feita' ? `${p.recebedor_detalhes || 'entregue'}, ${hora(p.data_hora_entrega || p.data_hora)}` : situacao === 'voltou' ? p.motivo_insucesso || 'não deu' : conhecido && aberta ? 'você já entregou aqui' : '',
  ].filter(Boolean).join(' · ');
  return (
    <li className={`rt-parada ${aberta ? 'aberta' : ''} ${situacao === 'feita' ? 'rt-feita' : situacao === 'voltou' ? 'rt-voltou' : ''}`} data-testid={`numero-${g.numeroChave}`}>
      <button type="button" className="rt-linha" aria-expanded={aberta} onClick={onAbrir}>
        <Numero n={g.numeroNome} />
        <span className="rt-quem">
          <b>{nomes.slice(0, 2).join(', ')}{nomes.length > 2 && ` e mais ${nomes.length - 2}`}</b>
          {g.pendentes.length > 0 ? <span className="atencao">confirmar o local</span> : detalhe && <span>{detalhe}</span>}
        </span>
        {!aberta && situacao === 'falta' && vez.length > 1 && <span className="rt-qtd">{vez.length}</span>}
        {so && <SeloDaFoto entrega={p} />}
      </button>
      {aberta && (
        <div className="rt-dentro">
          {so ? <AcoesDoPacote p={p} a={a} /> : (
            <>
              {g.pendentes.map((x) => <Duvida key={x.pacote.id_entrega} x={x} a={a} />)}
              {g.destinos.map((d) => <Destino key={d.id} d={d} a={a} vez={situacao === 'falta' && vez.length === 1 ? p.id_entrega : undefined} mostrarSemNome={g.destinos.length > 1 || g.pendentes.length > 0} />)}
            </>
          )}
        </div>
      )}
    </li>
  );
}
