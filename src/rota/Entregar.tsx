/**
 * NA PORTA: a câmera abre sozinha, depois é dizer quem recebeu e pronto. Serve para um pacote ou para vários do mesmo lugar.
 * O histórico só sugere quem costuma receber; o registro guarda quem a pessoa confirmou agora.
 */
import { useMemo, useState } from 'react';
import { interpretarComplemento } from '../domain/endereco';
import { aplicarEntrega, aplicarInsucesso } from '../domain/entrega';
import { registrarRecebedor, sugerirRecebedores } from '../domain/memoria';
import { PARENTESCOS, type Recebedor, descreverRecebedor, recebedorDoRotulo, rotuloDoRecebedor } from '../domain/recebedor';
import { statusEntregue } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import { FotosDaEntrega, useProva } from '../fotos/FotosDaEntrega';
import { useMemoria } from '../state/MemoriaContext';
import type { DeliveryData, ReceiverType } from '../types';
import { triggerCoinBurst } from '../utils/rewardEffect';
import { buildGroupedWhatsAppMessage, buildInsucessoWhatsAppMessage, copyTextToClipboard, getFormattedCurrentDate, getFormattedCurrentTime } from '../utils/whatsappHelper';
import { Folha, Traco, plural } from './pecas';

const QUEM: Array<{ tipo: ReceiverType; nome: string; pergunta?: string }> = [
  { tipo: 'proprio_morador', nome: 'O morador' },
  { tipo: 'familiar', nome: 'Familiar', pergunta: 'Nome (opcional)' },
  { tipo: 'vizinho', nome: 'Vizinho', pergunta: 'Número ou nome do vizinho' },
  { tipo: 'portaria', nome: 'Portaria', pergunta: 'Nome do porteiro' },
  { tipo: 'terceiros', nome: 'Outra pessoa', pergunta: 'Nome de quem recebeu' },
  { tipo: 'local_seguro', nome: 'Lugar seguro', pergunta: 'Onde ficou (grade, portão…)' },
];
const MOTIVOS = ['Morador ausente / Ninguém atende', 'Endereço não localizado / Nº não encontrado', 'Acesso impedido / Portão trancado', 'Cachorro solto / Risco no local', 'Recusado pelo destinatário', 'Sem local seguro / Chuva forte', 'Outro motivo'];

interface Props {
  pacotes: DeliveryData[];
  destinoId?: string;
  modo: 'entrega' | 'insucesso';
  onFechar: () => void;
  onPronto: (l: DeliveryData[]) => void;
}

export function Entregar({ pacotes, destinoId, modo, onFechar, onPronto }: Props) {
  const { memoria, atualizar } = useMemoria();
  const p = pacotes[0];
  const registro = pacotes.every(statusEntregue);
  const [corrigindo, setCorrigindo] = useState(false);
  // Num grupo aberto, o que já foi entregue não entra de novo.
  const daVez = useMemo(() => (registro ? pacotes : pacotes.filter((x) => !statusEntregue(x))), [pacotes, registro]);
  const [fora, setFora] = useState<string[]>([]);
  const vao = useMemo(() => daVez.filter((x) => !fora.includes(x.id_entrega)), [daVez, fora]);
  const mesmaPessoa = new Set(daVez.map((x) => chaveTexto(x.nome_destinatario))).size === 1;
  const [quem, setQuem] = useState<Recebedor>({ tipo: mesmaPessoa ? 'proprio_morador' : 'portaria', parentesco: '', detalhe: '' });
  const [falhou, setFalhou] = useState(modo === 'insucesso');
  const [motivo, setMotivo] = useState(p.status === 'insucesso' && p.motivo_insucesso ? (MOTIVOS.includes(p.motivo_insucesso) ? p.motivo_insucesso : 'Outro motivo') : MOTIVOS[0]);
  const [outro, setOutro] = useState(p.motivo_insucesso && !MOTIVOS.includes(p.motivo_insucesso) ? p.motivo_insucesso : '');
  const [copiado, setCopiado] = useState(false);
  const prova = useProva(vao);

  const unidadeChave = mesmaPessoa ? interpretarComplemento(p.complemento || p.endereco_complemento || '').unidade?.chave : undefined;
  const conhecidos = useMemo(() => sugerirRecebedores(memoria, destinoId, { unidadeChave }).filter((c) => QUEM.some((q) => q.tipo === c.categoria)).slice(0, 4), [memoria, destinoId, unidadeChave]);
  const escolha = QUEM.find((q) => q.tipo === quem.tipo)!;
  const quando = registro ? p.data_hora_entrega || p.data_hora : undefined;
  const recebedor = registro && !corrigindo ? p.recebedor_detalhes : descreverRecebedor(quem);
  const razao = motivo === 'Outro motivo' ? outro.trim() || motivo : motivo;
  const texto = () => {
    const d = quando ? new Date(quando) : new Date();
    const hora = { customDate: getFormattedCurrentDate(d), customTime: getFormattedCurrentTime(d) };
    return falhou ? buildInsucessoWhatsAppMessage(p, razao, hora) : buildGroupedWhatsAppMessage(vao, { ...hora, customReceiver: recebedor });
  };

  const concluir = async (e: React.MouseEvent, copiar: boolean) => {
    const agora = new Date().toISOString();
    const msg = texto();
    if (copiar) await copyTextToClipboard(msg);
    if (falhou) return onPronto(vao.map((x) => aplicarInsucesso(x, razao, agora, msg)));
    const rotulo = rotuloDoRecebedor(quem);
    if (destinoId && rotulo) atualizar((m) => registrarRecebedor(m, destinoId, { categoria: quem.tipo, rotulo, unidadeChave }, agora));
    if (!registro) triggerCoinBurst(vao.length * 2, vao.length > 1 ? plural(vao.length, 'pacote') : p.nome_destinatario, e);
    // Corrigir quem recebeu não muda a hora em que a entrega aconteceu.
    onPronto(vao.map((x) => aplicarEntrega(x, { recebedor_tipo: quem.tipo, recebedor_detalhes: recebedor, texto: msg }, registro ? x.data_hora_entrega || x.data_hora : agora)));
  };
  const copiar = async () => {
    setCopiado(await copyTextToClipboard(texto()));
    setTimeout(() => setCopiado(false), 2000);
  };

  const semFoto = !falhou && !registro && prova.temHub && !prova.completa;
  const lugar = `${p.endereco_rua}, ${p.numero_casa || p.endereco_numero || 'S/N'}${daVez.length === 1 && p.complemento ? `, ${p.complemento}` : ''}`;
  return (
    <Folha titulo={<>{daVez.length > 1 ? plural(daVez.length, 'pacote') : p.nome_destinatario || 'Morador'}<small>{lugar}</small></>} onFechar={onFechar}>
      <div className="rt-corpo">
        {registro && !corrigindo ? (
          <>
            <p className="rt-recibo"><Traco d="certo" /><span><b>{p.recebedor_detalhes || 'Entregue'}</b><span>{getFormattedCurrentDate(new Date(quando!))} às {getFormattedCurrentTime(new Date(quando!))}</span></span></p>
            <FotosDaEntrega entregas={pacotes} concluida />
          </>
        ) : falhou ? (
          <div className="rt-escolha" role="radiogroup" aria-label="O que aconteceu">
            <p><b>O que aconteceu?</b></p>
            {MOTIVOS.map((m) => <button key={m} type="button" role="radio" aria-checked={motivo === m} onClick={() => setMotivo(m)}><i /><span>{m.split(' / ')[0]}</span></button>)}
            {motivo === 'Outro motivo' && <input type="text" autoFocus className="rt-campo" value={outro} onChange={(e) => setOutro(e.target.value)} placeholder="Conte em poucas palavras" aria-label="Outro motivo" />}
          </div>
        ) : (
          <>
            <FotosDaEntrega entregas={vao} concluida={registro} abrirSozinha={!registro} />
            {daVez.length > 1 && (
              <div className="rt-marcar">
                {daVez.map((x) => {
                  const vai = !fora.includes(x.id_entrega);
                  return <button key={x.id_entrega} type="button" role="checkbox" aria-checked={vai} disabled={vai && vao.length === 1} onClick={() => setFora(vai ? [...fora, x.id_entrega] : fora.filter((f) => f !== x.id_entrega))}><i>{vai && <Traco d="certo" />}</i><span>{x.nome_destinatario || 'Morador'}{x.complemento && `, ${x.complemento}`}</span></button>;
                })}
              </div>
            )}
            <div className="rt-quemfoi" role="radiogroup" aria-label="Quem recebeu">
              <h3>Quem recebeu?</h3>
              {conhecidos.map((c) => {
                const r = recebedorDoRotulo(c.categoria as ReceiverType, c.rotulo);
                const este = descreverRecebedor(r) === descreverRecebedor(quem);
                return <button key={c.chave} type="button" role="radio" aria-checked={este} className="conhecido" data-testid="recebedor-conhecido" onClick={() => setQuem(r)}><b>{c.rotulo}</b><span>{QUEM.find((q) => q.tipo === c.categoria)!.nome}, já recebeu {c.vezes === 1 ? 'aqui' : `${c.vezes} vezes`}</span></button>;
              })}
              {QUEM.map((q) => <button key={q.tipo} type="button" role="radio" aria-checked={quem.tipo === q.tipo} onClick={() => setQuem({ tipo: q.tipo, parentesco: '', detalhe: '' })}>{q.nome}</button>)}
            </div>
            {quem.tipo === 'familiar' && <div className="rt-ruas" style={{ padding: 0 }} role="group" aria-label="Parentesco">{PARENTESCOS.map((x) => <button key={x} type="button" aria-current={quem.parentesco === x} onClick={() => setQuem({ ...quem, parentesco: quem.parentesco === x ? '' : x })}>{x}</button>)}</div>}
            {escolha.pergunta && <input type="text" className="rt-campo" value={quem.detalhe} onChange={(e) => setQuem({ ...quem, detalhe: e.target.value })} placeholder={escolha.pergunta} aria-label={escolha.pergunta} />}
          </>
        )}
      </div>
      <footer className="rt-pe">
        {registro && !corrigindo ? (
          <div className="rt-botoes">
            <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={() => void copiar()}>{copiado ? 'Copiado' : 'Copiar o texto'}</button>
            <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={() => setCorrigindo(true)}>Corrigir quem recebeu</button>
          </div>
        ) : (
          <>
            <button type="button" className={semFoto ? 'rt-fraco' : 'rt-forte'} onClick={(e) => void concluir(e, false)}>
              <Traco d="certo" />{corrigindo ? 'Salvar' : falhou ? 'Registrar que não deu' : semFoto ? 'Entregar sem foto' : vao.length > 1 ? `Entregar os ${vao.length}` : 'Entregue'}
            </button>
            {!corrigindo && (
              <div className="rt-botoes rt-miudos">
                <button type="button" onClick={(e) => void concluir(e, true)}>{falhou ? 'Registrar' : 'Entregar'} e copiar o texto</button>
                {daVez.length === 1 && <button type="button" onClick={() => setFalhou(!falhou)}>{falhou ? 'Consegui entregar' : 'Não deu'}</button>}
              </div>
            )}
          </>
        )}
      </footer>
    </Folha>
  );
}
