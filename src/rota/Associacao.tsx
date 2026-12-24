/** ASSOCIAÇÃO: a lista de nomes que fica com a associação de moradores, pronta para mandar no WhatsApp. Nome repetido soma. */
import { useEffect, useRef, useState } from 'react';
import { buildAssociationWhatsAppMessage, copyTextToClipboard, shareOrOpenWhatsApp } from '../utils/whatsappHelper';
import { Traco, plural } from './pecas';
import { useVozLivre } from './voz';

interface Item {
  id: string;
  name: string;
  count: number;
  codes?: string[];
}

const CHAVE_LISTA = 'logiscan_association_list_v2';
const CHAVE_NOME = 'logiscan_assoc_name_v2';
/** Lista fictícia que a versão antiga gravava no primeiro uso. Só é descartada se for EXATAMENTE ela. */
const DEMO = 'Diego Vicente:#1021,#1025|Maria de Lourdes:#1022|Rafael Santos:#1023,#1024,#1026';
const ler = (): Item[] => {
  try {
    const l = JSON.parse(localStorage.getItem(CHAVE_LISTA) || '[]');
    return Array.isArray(l) && l.map((i) => `${i.name}:${(i.codes ?? []).join(',')}`).join('|') !== DEMO ? l : [];
  } catch {
    return [];
  }
};

export function Associacao({ onAvisar }: { onAvisar: (texto: string) => void }) {
  const [lista, setLista] = useState<Item[]>(ler);
  const [local, setLocal] = useState(() => localStorage.getItem(CHAVE_NOME) || '');
  const [responsavel, setResponsavel] = useState('');
  const [nome, setNome] = useState('');
  const campo = useRef<HTMLInputElement>(null);
  useEffect(() => localStorage.setItem(CHAVE_LISTA, JSON.stringify(lista)), [lista]);
  useEffect(() => localStorage.setItem(CHAVE_NOME, local), [local]);

  /** Um nome ou vários (colados por linha, vírgula ou ponto e vírgula). */
  const incluir = (texto: string) => {
    const nomes = texto.split(/[\n,;]+/).map((s) => s.trim()).filter(Boolean);
    setLista((l) => nomes.reduce((acc, n) => (acc.some((i) => i.name.toLowerCase() === n.toLowerCase()) ? acc.map((i) => (i.name.toLowerCase() === n.toLowerCase() ? { ...i, count: i.count + 1 } : i)) : [...acc, { id: crypto.randomUUID(), name: n, count: 1 }]), l));
    setNome('');
    campo.current?.focus();
  };
  const voz = useVozLivre(incluir);
  const somar = (id: string, n: number) => setLista((l) => l.map((i) => (i.id === id ? { ...i, count: i.count + n } : i)).filter((i) => i.count > 0));
  const total = lista.reduce((s, i) => s + i.count, 0);
  const mensagem = () => buildAssociationWhatsAppMessage(local, lista, { responsavel: responsavel || undefined });

  return (
    <div className="rt">
      <div className="rt-titulo" style={{ padding: 0 }}>
        <h1>{local || 'Associação'}</h1>
        {total > 0 && <p className="rt-falta"><b key={total}>{total}</b>{total === 1 ? 'pacote' : 'pacotes'}</p>}
      </div>
      <form className="rt-incluir" onSubmit={(e) => { e.preventDefault(); if (nome.trim()) incluir(nome); }}>
        <input
          ref={campo} type="text" className="rt-campo" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome do morador" aria-label="Nome do morador"
          onPaste={(e) => {
            const t = e.clipboardData.getData('text');
            if (!/[\n,;]/.test(t)) return;
            e.preventDefault(); // colou a lista inteira: entra de uma vez
            incluir(t);
          }}
        />
        {voz.tem && <button type="button" className={`rt-lado ${voz.ouvindo ? 'ouvindo' : ''}`} onClick={voz.alternar} aria-pressed={voz.ouvindo}><Traco d="voz" />{voz.ouvindo ? 'Ouvindo' : 'Falar'}</button>}
        <button type="submit" className="rt-lado soma" aria-label="Incluir"><Traco d="mais" /></button>
      </form>

      {lista.length === 0 ? (
        <div className="rt-fim"><h2>Lista vazia</h2><p>Escreva, fale ou cole os nomes. O repetido soma sozinho.</p></div>
      ) : (
        <>
          <ul className="rt-paradas">
            {lista.map((i) => (
              <li key={i.id} className="rt-parada rt-morador">
                <b>{i.name}</b>
                <button type="button" onClick={() => somar(i.id, -1)} aria-label={`Tirar 1 de ${i.name}`}>−</button>
                <span key={i.count}>{i.count}</span>
                <button type="button" onClick={() => somar(i.id, 1)} aria-label={`Somar 1 para ${i.name}`}>+</button>
              </li>
            ))}
          </ul>
          <div className="rt-acoes">
            <button type="button" className="rt-forte" onClick={() => void shareOrOpenWhatsApp(mensagem())}>Mandar a lista, {plural(total, 'pacote')}</button>
            <div className="rt-botoes">
              <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={async () => onAvisar((await copyTextToClipboard(mensagem())) ? 'Lista copiada.' : 'O celular não deixou copiar.')}>Copiar</button>
              <button type="button" className="rt-fraco" style={{ flex: 1 }} onClick={() => window.confirm('Limpar todos os nomes desta lista?') && setLista([])}>Limpar</button>
            </div>
          </div>
        </>
      )}
      <details className="rt-detalhes">
        <summary>Nome da associação e quem recebe</summary>
        <input type="text" className="rt-campo" value={local} onChange={(e) => setLocal(e.target.value)} placeholder="Nome da associação" aria-label="Nome da associação" />
        <input type="text" className="rt-campo" value={responsavel} onChange={(e) => setResponsavel(e.target.value)} placeholder="Quem recebe lá" aria-label="Quem recebe lá" />
      </details>
    </div>
  );
}
