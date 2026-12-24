/**
 * GUARDAR UM PACOTE, o mais rápido possível: digita o número e quem mora lá já aparece; um toque guarda.
 * A folha fica aberta e o número volta a ficar vazio, pronto para o próximo pacote da pilha.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { MANILHA_SUB_STREETS } from '../data/cajuStreets';
import { enderecoDoPacote } from '../domain/agrupamento';
import { cadastrarPacote, confirmarDestino, montarPacote } from '../domain/cadastro';
import { interpretarNumero, textoComplemento } from '../domain/endereco';
import { type DestinoConhecido, type Entrada, compararNumeros, destinosDasRuas, entradasDoDestino } from '../domain/memoria';
import { ehAreaManilha } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import { useMemoria } from '../state/MemoriaContext';
import type { DeliveryData } from '../types';
import { Casas } from './Casas';
import { Folha, Numero, Traco } from './pecas';
import { useVoz } from './voz';

/** Quantos conhecidos mostrar de uma vez: o número digitado estreita a lista. */
const NA_LISTA = 40;

interface Props {
  rua: string;
  ruas: string[];
  pacotes: DeliveryData[];
  onRua: (rua: string) => void;
  onGuardar: (p: DeliveryData) => void;
  onDesfazer: (id: string) => void;
  onLote: () => void;
  onEtiqueta: () => void;
  subRua: string;
  onSubRua: (s: string) => void;
  onFechar: () => void;
}

export function Guardar({ rua, ruas, pacotes, onRua, onGuardar, onDesfazer, onLote, onEtiqueta, subRua, onSubRua, onFechar }: Props) {
  const { memoria, atualizar } = useMemoria();
  const [numero, setNumero] = useState('');
  const [complemento, setComplemento] = useState('');
  const [nome, setNome] = useState('');
  const [arrumar, setArrumar] = useState(false);
  const [salvo, setSalvo] = useState<{ id: string; texto: string; duvida: boolean } | null>(null);
  const campo = useRef<HTMLInputElement>(null);
  const manilha = ehAreaManilha(rua);
  const lista = ruas.some((r) => chaveTexto(r) === chaveTexto(rua)) ? ruas : [rua, ...ruas];
  const tira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tira.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [rua]);
  const voz = useVoz((v) => {
    if (v.numero) setNumero(v.numero);
    if (v.complemento) setComplemento(v.complemento);
    if (v.nome) setNome(v.nome);
  });

  /** Quem o Street já conhece aqui: número que começa com o digitado e nome que contém o digitado. */
  const conhecidos = useMemo(() => {
    const n = numero.trim() ? interpretarNumero(numero).chave : '';
    const q = chaveTexto(nome);
    const naRota = (d: DestinoConhecido, e: Entrada) =>
      pacotes.filter((p) => {
        const end = enderecoDoPacote(p);
        return (p.destino_id ?? end.destinoId) === d.id && (end.unidade?.chave ?? '') === (e.unidadeChave ?? '') && (!e.pessoaChave || chaveTexto(p.nome_destinatario) === e.pessoaChave);
      }).length;
    return destinosDasRuas(memoria, [chaveTexto(manilha ? subRua : rua)])
      .filter((d) => !n || d.numeroChave.startsWith(n))
      .flatMap((d) => entradasDoDestino(d).map((e) => ({ d, e })))
      .filter(({ d, e }) => !q || [e.nome, d.contextoNome].some((t) => chaveTexto(t).includes(q)))
      .sort((a, b) => Number(b.d.numeroChave === n) - Number(a.d.numeroChave === n) || compararNumeros(a.d.numeroChave, b.d.numeroChave))
      .slice(0, NA_LISTA)
      .map((x) => ({ ...x, naRota: naRota(x.d, x.e) }));
  }, [memoria, pacotes, numero, nome, manilha, subRua, rua]);

  const pronto = (p: DeliveryData, duvida: boolean) => {
    onGuardar(p);
    navigator.vibrate?.(40);
    setSalvo({ id: p.id_entrega, duvida, texto: `${p.numero_casa}${p.complemento ? `, ${p.complemento}` : ''} · ${p.nome_destinatario}` });
    setNumero('');
    setComplemento('');
    setNome('');
    campo.current?.focus();
  };
  const dados = (x: { numero: string; complemento?: string; nome?: string }) =>
    montarPacote({ ...x, rua: manilha ? 'Manilha' : rua, subRuaManilha: manilha ? subRua : undefined }, new Date().toISOString(), pacotes.map((p) => p.codigo_pacote));

  const guardarConhecido = (d: DestinoConhecido, e: Entrada) => {
    // A pessoa ESCOLHEU este destino: o vínculo é explícito, não há dúvida a resolver.
    const r = confirmarDestino(memoria, dados({ numero: d.numeroNome, complemento: textoComplemento(d.contextoNome, e.unidadeRotulo), nome: e.nome }), d.id, new Date().toISOString());
    atualizar(() => r.memoria);
    pronto(r.pacote, false);
  };
  const guardarDigitado = () => {
    if (!numero.trim()) return campo.current?.focus();
    const r = cadastrarPacote(memoria, dados({ numero, complemento, nome }), new Date().toISOString());
    atualizar(() => r.memoria);
    pronto(r.pacote, r.pendente);
  };

  if (arrumar) return <Casas rua={rua} chaves={(manilha ? MANILHA_SUB_STREETS.map((x) => x.name) : [rua]).map(chaveTexto)} onFechar={() => setArrumar(false)} />;

  return (
    <Folha titulo="Guardar pacote" cheia onFechar={onFechar}>
      <button type="button" className="rt-forte rt-ler" onClick={onEtiqueta}><Traco d="camera" />Foto da etiqueta</button>
      <div className="rt-ruas" ref={tira} role="group" aria-label="Rua">
        {lista.map((r) => <button key={r} type="button" aria-current={chaveTexto(r) === chaveTexto(rua)} onClick={() => onRua(r)}>{r.replace(/^Rua /, '')}</button>)}
      </div>
      {manilha && (
        <div className="rt-ruas" role="group" aria-label="Rua da Manilha">
          {MANILHA_SUB_STREETS.map((s) => <button key={s.id} type="button" aria-current={s.name === subRua} onClick={() => onSubRua(s.name)}>{s.type === 'letra' ? s.name.replace(/rua\s*/i, '').toUpperCase() : s.name.replace(/^Rua (do |Nossa Senhora da )?/, '')}</button>)}
        </div>
      )}
      <form className="rt-digita" onSubmit={(e) => { e.preventDefault(); guardarDigitado(); }}>
        <input ref={campo} autoFocus className="numero" type="text" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Número da casa" aria-label="Número da casa" />
        {voz.tem && <button type="button" className={`rt-lado ${voz.ouvindo ? 'ouvindo' : ''}`} onClick={voz.alternar} aria-pressed={voz.ouvindo}><Traco d="voz" />{voz.ouvindo ? 'Ouvindo' : 'Falar'}</button>}
        <div className="rt-outros">
          <input type="text" value={complemento} onChange={(e) => setComplemento(e.target.value)} placeholder="Apto, casa…" aria-label="Complemento" />
          <input type="text" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome de quem recebe" aria-label="Nome de quem recebe" />
        </div>
        {numero.trim() && <button type="submit" className="rt-forte"><Traco d="mais" />Guardar nº {numero.trim()}{complemento.trim() && `, ${complemento.trim()}`}</button>}
      </form>
      {salvo && (
        <div className={`rt-salvo ${salvo.duvida ? 'duvida' : ''}`} role="status" key={salvo.id}>
          <span>{salvo.duvida ? `Guardado, falta confirmar o local: ${salvo.texto}` : `Guardado: ${salvo.texto}`}</span>
          <button type="button" onClick={() => { onDesfazer(salvo.id); setSalvo(null); }}>Desfazer</button>
        </div>
      )}
      <div className="rt-corpo">
        <div className="rt-sabe">
          {conhecidos.length > 0 && <p>{numero.trim() ? 'Quem você já conhece aí. Um toque guarda.' : 'Casas que você já conhece. Um toque guarda.'}</p>}
          {conhecidos.map(({ d, e, naRota }) => (
            <button key={`${d.id}|${e.chave}`} type="button" data-testid="conhecido" onClick={() => guardarConhecido(d, e)}>
              <Numero n={d.numeroNome} />
              <span className="rt-quem"><b>{e.nome ?? d.contextoNome ?? 'Morador'}</b><span>{[e.nome && d.contextoNome, e.unidadeRotulo, naRota > 0 && 'já na rota'].filter(Boolean).join(' · ')}</span></span>
              <span className={`rt-mais ${naRota ? 'na' : ''}`} key={naRota}>{naRota || <Traco d="mais" />}</span>
            </button>
          ))}
          {conhecidos.length === 0 && <p>{numero.trim() || nome.trim() ? 'Ninguém conhecido aí ainda. Guarde e o Street aprende.' : 'Nada conhecido nesta rua ainda. O que você guardar fica na memória.'}</p>}
        </div>
        <div className="rt-links">
          <button type="button" className="rt-link" onClick={onLote}>Vários de uma vez</button>
          <button type="button" className="rt-link" onClick={() => setArrumar(true)}>Arrumar casas salvas</button>
        </div>
      </div>
    </Folha>
  );
}
