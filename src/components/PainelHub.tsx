/**
 * A ponte com o LogiScan HUB, em três pedaços: `EntrarNoHub` (sem perfil), `AvisosDoHub` (o que pede decisão, em cima da
 * lista) e `PainelHub` (a folha "Você": envio, carga e troca de perfil).
 * - Sem perfil ativo: "Quem está usando este aparelho?" (perfis vêm do HUB).
 * - Com perfil: buscar/aceitar a carga DESTE perfil, enviar entregas/insucessos ao HUB, trocar de perfil.
 * O arquivo continua disponível como fallback. Só exibe e chama handlers — regras em src/domain/cargaHub.ts.
 */
import React, { useRef, useState } from 'react';
import { Folha, plural } from '../rota/pecas';
import type { DeliveryData } from '../types';
import { ehAdmin, type DadosNovaConta, type PapelConta } from '../domain/conta';
import { LoginHub, type RetornoLogin } from './LoginHub';
import type { AjudanteHub, DocumentoCarga, ItemSaida, RuaEmRevisao } from '../domain/cargaHub';
import { statusEntregue } from '../domain/ruas';

export interface PropsDoHub {
  deliveries: DeliveryData[];
  ajudante: AjudanteHub | null;
  saida: ItemSaida[];
  aviso: { tipo: 'ok' | 'erro'; texto: string } | null;
  /** Perfis vindos do HUB (null = HUB fora do ar / ainda não consultado). */
  perfis: AjudanteHub[] | null;
  /** Perfis com coisas guardadas neste aparelho. */
  guardados: AjudanteHub[];
  urlHub: string;
  cargaOferecida: { doc: DocumentoCarga; novos: number; retirados: number } | null;
  onEscolherPerfil: (a: AjudanteHub) => void;
  /** Login/criação de conta (a conta vive no HUB; o Hugo aprova). */
  onEntrar: (usuario: string, pin: string) => Promise<RetornoLogin>;
  onCriarConta: (dados: DadosNovaConta) => Promise<RetornoLogin>;
  /** Papel da conta logada (null = perfil sem conta). */
  papel: PapelConta | null;
  onBuscarCarga: () => void;
  onAceitarCarga: () => void;
  onCarregarArquivo: (arquivo: File) => void;
  onEnviarAoHub: (modo?: 'hub' | 'arquivo') => void;
  onEncerrarSessao: (opcoes?: { confirmado?: boolean }) => void;
  onRecarregarPerfis: () => void;
  onMudarUrlHub: (url: string) => void;
  /** Ruas/regiões da carga que o Street não reconheceu (NOVA RUA / CONHECIMENTO NÃO RECONHECIDO). */
  revisaoRuas: RuaEmRevisao[];
  /** Cards existentes onde dá para encaixar. */
  cardsParaEncaixe: string[];
  onEncaixarRua: (chave: string, card: string) => void;
  onCriarCardRua: (chave: string, nome: string) => void;
  onCriarCardRegiao: (regiao: string) => void;
  /** Faixa "Repasse do X para Y" (rota repassada na hora pelo HUB). */
  repasse: { chave: string; texto: string } | null;
  onDispensarRepasse: () => void;
  moedas: number;
}

/** Uma rua não reconhecida: encaixar num card que já existe ou criar o card — só por decisão da pessoa. */
const LinhaRevisao: React.FC<{
  r: RuaEmRevisao;
  cards: string[];
  onEncaixar: (card: string) => void;
  onCriarRua: () => void;
  onCriarRegiao: () => void;
}> = ({ r, cards, onEncaixar, onCriarRua, onCriarRegiao }) => {
  const [card, setCard] = useState('');
  return (
    <li style={{ display: 'grid', gap: '0.5rem' }}>
      <p><b>{r.nome}</b>, {plural(r.pacotes, 'pacote')}{r.regiao && ` (no HUB: ${r.regiao})`}</p>
      <div className="rt-botoes">
        <select value={card} onChange={(e) => setCard(e.target.value)} aria-label={`Rua para ${r.nome}`}>
          <option value="">Fica em qual rua?</option>
          {cards.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button type="button" disabled={!card} onClick={() => onEncaixar(card)} className="rt-fraco">Encaixar</button>
      </div>
      <div className="rt-links">
        <button type="button" className="rt-link" onClick={onCriarRua}>É rua nova: criar “{r.nome}”</button>
        {r.regiao && <button type="button" className="rt-link" onClick={onCriarRegiao}>Criar a região “{r.regiao}”</button>}
      </div>
    </li>
  );
};

/** O que pede decisão do ajudante. Sem nada pendente, não ocupa nenhum espaço. */
export const AvisosDoHub: React.FC<PropsDoHub> = (p) => (
  <>
    {p.repasse && (
      <div role="status" className="rt-aviso"><b>{p.repasse.texto}</b><button type="button" onClick={p.onDispensarRepasse} className="rt-fraco">Entendi</button></div>
    )}
    {p.ajudante && p.cargaOferecida && (
      <div className="rt-aviso">
        <p><b>Carga {p.cargaOferecida.doc.carga.codigo}</b>, {plural(p.cargaOferecida.doc.pacotes.length, 'pacote')}{p.cargaOferecida.retirados > 0 && `, ${p.cargaOferecida.retirados} saíram`}.</p>
        <button type="button" onClick={p.onAceitarCarga} className="rt-forte">Carregar</button>
      </div>
    )}
    {p.revisaoRuas.length > 0 && (
      <div className="rt-aviso" role="region" aria-label="Ruas não reconhecidas">
        <p><b>O Street não conhece {p.revisaoRuas.length === 1 ? 'esta rua' : 'estas ruas'}.</b> Diga onde ficam.</p>
        <ul>
          {p.revisaoRuas.map((r) => (
            <LinhaRevisao key={r.chave} r={r} cards={p.cardsParaEncaixe} onEncaixar={(card) => p.onEncaixarRua(r.chave, card)} onCriarRua={() => p.onCriarCardRua(r.chave, r.nome)} onCriarRegiao={() => r.regiao && p.onCriarCardRegiao(r.regiao)} />
          ))}
        </ul>
      </div>
    )}
  </>
);

/** Escolher o arquivo da carga (quando o HUB está fora do ar). */
const BotaoArquivo: React.FC<{ onArquivo: (f: File) => void; children: React.ReactNode }> = ({ onArquivo, children }) => {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept=".json,application/json" hidden data-testid="arquivo-carga" onChange={(e) => { const f = e.target.files?.[0]; if (f) onArquivo(f); e.target.value = ''; }} />
      <button type="button" className="rt-link" onClick={() => input.current?.click()}>{children}</button>
    </>
  );
};

const EnderecoDoHub: React.FC<Pick<PropsDoHub, 'urlHub' | 'onMudarUrlHub'>> = (p) => {
  const [url, setUrl] = useState(p.urlHub);
  return (
    <form className="rt-botoes" onSubmit={(e) => { e.preventDefault(); p.onMudarUrlHub(url); }}>
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Endereço do HUB" aria-label="Endereço do HUB" inputMode="url" autoCapitalize="none" className="rt-campo" />
      <button type="submit" className="rt-fraco">Salvar</button>
    </form>
  );
};

/** Sem ninguém no aparelho: entrar vem antes de tudo. O modo livre continua funcionando embaixo. */
export const EntrarNoHub: React.FC<PropsDoHub> = (p) => {
  const [semConta, setSemConta] = useState(false);
  // perfis para escolher: os do HUB + os que têm coisas guardadas aqui (mesmo com o HUB fora do ar)
  const opcoes = [...(p.perfis ?? [])];
  p.guardados.forEach((g) => !opcoes.some((o) => o.id === g.id) && opcoes.push(g));
  const escolher = (p.urlHub && semConta) || (!p.urlHub && opcoes.length > 0);
  return (
    <section className="rt-entrar" aria-label="Entrar no LogiScan">
      <h2>{escolher ? 'Quem está com este celular?' : 'Entre para receber sua rota'}</h2>
      {p.urlHub && !semConta && <LoginHub onEntrar={p.onEntrar} onCriarConta={p.onCriarConta} />}
      {escolher && (
        <div style={{ display: 'grid', gap: '0.5rem' }}>
          {opcoes.map((o) => <button key={o.id} type="button" onClick={() => p.onEscolherPerfil(o)} className="rt-fraco">{o.nome}{p.guardados.some((g) => g.id === o.id) && ' (tem carga guardada)'}</button>)}
          {opcoes.length === 0 && <p>{p.perfis === null ? 'O HUB não respondeu.' : 'Nenhum perfil no HUB.'}</p>}
        </div>
      )}
      <details>
        <summary>Outras formas de entrar</summary>
        <div className="rt-links">
          {p.urlHub && <button type="button" className="rt-link" onClick={() => setSemConta(!semConta)}>{semConta ? 'Voltar ao login' : 'Perfil sem conta'}</button>}
          {escolher && <button type="button" className="rt-link" onClick={p.onRecarregarPerfis}>Procurar perfis de novo</button>}
          <BotaoArquivo onArquivo={p.onCarregarArquivo}>Carregar arquivo da carga</BotaoArquivo>
        </div>
        <EnderecoDoHub urlHub={p.urlHub} onMudarUrlHub={p.onMudarUrlHub} />
      </details>
    </section>
  );
};

/** A folha "Você": quem está no aparelho, se tudo chegou ao HUB, e a troca de perfil. */
export const PainelHub: React.FC<PropsDoHub & { onFechar: () => void }> = (p) => {
  const [trocando, setTrocando] = useState(false);
  const { ajudante } = p;
  const daCarga = ajudante ? p.deliveries.filter((d) => d.hub?.ajudante_id === ajudante.id) : [];
  const cargas = Array.from(new Set(daCarga.map((d) => d.hub!.carga_codigo)));
  const entregues = daCarga.filter(statusEntregue).length;
  const aEnviar = p.saida.filter((e) => !e.exportado_em).length;
  return (
    <Folha titulo="Você" onFechar={p.onFechar}>
      <div className="rt-corpo">
        {!ajudante ? <EntrarNoHub {...p} /> : (
          <>
            <div className="rt-perfil">
              <b>{ajudante.nome.charAt(0).toUpperCase()}</b>
              <p><b>{ajudante.nome}{ehAdmin(p.papel) && ' (admin)'}</b><span>{daCarga.length ? `${entregues} de ${plural(daCarga.length, 'pacote')} entregues` : 'sem carga agora'}{p.moedas > 0 && ` · ${p.moedas} moedas hoje`}</span></p>
            </div>
            {aEnviar > 0 ? (
              <div className="rt-aviso" style={{ margin: 0 }}><p><b>{plural(aEnviar, 'registro')} ainda no celular.</b> Vai sozinho quando a internet voltar.</p><button type="button" onClick={() => p.onEnviarAoHub('hub')} disabled={!p.urlHub} className="rt-fraco">Enviar agora</button></div>
            ) : (
              p.saida.length > 0 && <p>Tudo o que você fez já está no HUB.</p>
            )}
            {p.aviso && <p role="status" className={p.aviso.tipo === 'erro' ? 'rt-aviso' : ''} style={{ margin: 0 }}>{p.aviso.texto}</p>}
            {trocando ? (
              <div className="rt-aviso" role="alertdialog" aria-label="Confirmar troca de perfil" style={{ margin: 0 }}>
                <p><b>Trocar de perfil?</b> A carga, a fila e a memória de {ajudante.nome} ficam guardadas neste celular. Nada é apagado.{aEnviar > 0 && ` ${plural(aEnviar, 'registro')} vai quando ${ajudante.nome} entrar de novo.`}</p>
                <div className="rt-botoes">
                  <button type="button" className="rt-forte" onClick={() => { setTrocando(false); p.onEncerrarSessao({ confirmado: true }); }}>Sim, trocar</button>
                  <button type="button" className="rt-fraco" onClick={() => setTrocando(false)}>Cancelar</button>
                </div>
              </div>
            ) : (
              <div className="rt-botoes">
                <button type="button" onClick={p.onBuscarCarga} disabled={!p.urlHub} className="rt-forte">Conferir minha carga</button>
                <button type="button" onClick={() => setTrocando(true)} className="rt-fraco">Trocar perfil</button>
              </div>
            )}
            <details>
              <summary>HUB fora do ar?</summary>
              <div className="rt-links">
                <BotaoArquivo onArquivo={p.onCarregarArquivo}>Carregar arquivo da carga</BotaoArquivo>
                {p.saida.length > 0 && <button type="button" className="rt-link" onClick={() => p.onEnviarAoHub('arquivo')}>Gerar arquivo de retorno</button>}
              </div>
              {cargas.length > 0 && <p>Carga {cargas.join(', ')}</p>}
              <EnderecoDoHub urlHub={p.urlHub} onMudarUrlHub={p.onMudarUrlHub} />
            </details>
          </>
        )}
      </div>
    </Folha>
  );
};
