/**
 * A ROTA: as paradas da rua, na ordem dos números, com a próxima já aberta. O que foi entregue desce para o fim.
 * Só mostra e chama as regras de src/domain; nenhuma decisão de endereço mora aqui.
 */
import confetti from 'canvas-confetti';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MANILHA_SUB_STREETS, getManilhaSubStreet } from '../data/cajuStreets';
import { type GrupoNumero, agruparRua, destinoIdDoPacote, filtrarGrupos } from '../domain/agrupamento';
import { cadastrarPacote, confirmarDestino, corrigirPacote, montarPacote } from '../domain/cadastro';
import { reabrirPacote } from '../domain/entrega';
import { idLogradouro } from '../domain/logradouro';
import { planejar } from '../domain/mapaDaCaixa';
import { contarPacotes, ehAreaManilha, pacotesDaRua, ruaNaCaixa } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import type { MapaDoAjudante } from '../mapa/estado';
import { TelaDoMapa, passeio } from '../mapa/TelaDoMapa';
import { useMemoria } from '../state/MemoriaContext';
import type { DeliveryData } from '../types';
import { Corrigir } from './Corrigir';
import { Entregar } from './Entregar';
import { Etiqueta, type HubDaEtiqueta } from './Etiqueta';
import { Guardar } from './Guardar';
import { Lote } from './Lote';
import { type AcoesDaParada, Parada, situacaoDoGrupo } from './Parada';
import { Traco, plural } from './pecas';

interface Props {
  pacotes: DeliveryData[];
  rua: string;
  ruas: string[];
  onRua: (rua: string) => void;
  onAdicionar: (l: DeliveryData[]) => void;
  onMudar: (d: DeliveryData) => void;
  onExcluir: (id: string) => void;
  onAvisar: (texto: string) => void;
  onFecharDia: () => void;
  /** Perfil do HUB em uso: a etiqueta lida entra na rota dele. */
  hub: HubDaEtiqueta | null;
  guardando: boolean;
  onGuardando: (v: boolean) => void;
  /** Mapa das regiões que estão com ele. */
  mapa: MapaDoAjudante;
}

interface Secao {
  chave: string;
  nome: string | null;
  grupos: GrupoNumero[];
  /** Posição desta rua na ordem de passar. */
  ordem?: number;
}

export function Rota({ pacotes, rua, ruas, onRua, onAdicionar, onMudar, onExcluir, onAvisar, onFecharDia, hub, guardando, onGuardando, mapa }: Props) {
  const { memoria, atualizar } = useMemoria();
  const manilha = ehAreaManilha(rua);
  const [subRua, setSubRua] = useState('Rua Leão XIII');
  const [busca, setBusca] = useState('');
  const [doMaior, setDoMaior] = useState(false);
  /** A parada que a pessoa abriu; null = a próxima da rota; '' = ela fechou. */
  const [escolhida, setEscolhida] = useState<string | null>(null);
  const [verFeitas, setVerFeitas] = useState(false);
  const [entregando, setEntregando] = useState<{ l: DeliveryData[]; modo: 'entrega' | 'insucesso' } | null>(null);
  const [corrigindo, setCorrigindo] = useState<DeliveryData | null>(null);
  const [lote, setLote] = useState(false);
  const [camera, setCamera] = useState(false);
  useEffect(() => {
    setEscolhida(null);
    setBusca('');
    setVerFeitas(false);
  }, [rua]);

  const daRua = useMemo(() => pacotesDaRua(pacotes, rua), [pacotes, rua]);
  const { total, entregues, insucessos, pendentes } = useMemo(() => contarPacotes(daRua), [daRua]);

  // Caixa com várias ruas (Quinta): cada rua é uma seção, na ordem de andar. A conta usa as ruas do DIA, não só as que
  // faltam: entregar não pode embaralhar o caminho no meio da rota.
  const ruasDaCaixa = useMemo(() => [...new Map(daRua.map((d) => [idLogradouro(ruaNaCaixa(d)), ruaNaCaixa(d)])).entries()].filter(([k]) => k).map(([, n]) => n).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })), [daRua]);
  const caixaId = daRua.find((d) => d.hub?.caixa)?.hub?.caixa?.id;
  const caixaNoMapa = mapa.hub.caixas.find((c) => c.id === caixaId);
  const assinatura = ruasDaCaixa.join('|');
  const comeco = caixaId ? mapa.comeco[caixaId] : undefined;
  const plano = useMemo(
    () => (caixaNoMapa && mapa.montado && ruasDaCaixa.length > 1 ? planejar(ruasDaCaixa, mapa.montado, mapa.hub.apelidos, caixaNoMapa.area, comeco) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [assinatura, mapa.montado, mapa.hub.apelidos, caixaNoMapa?.id, comeco],
  );
  const [verMapa, setVerMapa] = useState<{ caixa: string; marcar: boolean } | null>(null);
  const pedidas = mapa.hub.caixas.filter((c) => c.pedida && c.id !== caixaNoMapa?.id);
  const deHoje = useMemo(() => ruasDaCaixa.map((nome) => {
    const l = daRua.filter((d) => idLogradouro(ruaNaCaixa(d)) === idLogradouro(nome));
    const c = contarPacotes(l);
    return { nome, pacotes: c.total, faltam: c.pendentes, casas: [...new Set(l.filter((d) => d.status !== 'insucesso' && d.status !== 'entregue' && d.status !== 'concluido').map((d) => d.numero_casa || d.endereco_numero || '').filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })) };
  }), [ruasDaCaixa, daRua]);

  // O agrupamento é feito sobre TODOS os pacotes da rua; a busca só esconde, nunca muda em que destino cada um cai.
  const secoes = useMemo<Secao[]>(() => {
    const q = chaveTexto(busca);
    const visivel = (d: DeliveryData) =>
      !q || [d.nome_destinatario, d.recebedor_detalhes, d.codigo_pacote, d.numero_casa || d.endereco_numero, d.complemento || d.endereco_complemento, d.sub_rua_manilha, d.endereco_rua].some((t) => chaveTexto(t).includes(q));
    const montar = (l: DeliveryData[]) => {
      const g = filtrarGrupos(agruparRua(l, memoria), visivel);
      return doMaior ? g.reverse() : g;
    };
    if (!manilha && ruasDaCaixa.length > 1) {
      const naOrdem = [...(plano?.ordem ?? []), ...ruasDaCaixa.filter((r) => !plano?.ordem.includes(r))];
      return naOrdem.map((nome) => {
        const n = plano?.ordem.indexOf(nome) ?? -1;
        return { chave: idLogradouro(nome), nome, ordem: n < 0 ? undefined : n + 1, grupos: montar(daRua.filter((d) => idLogradouro(ruaNaCaixa(d)) === idLogradouro(nome))) };
      }).filter((s) => s.grupos.length > 0);
    }
    if (!manilha) return [{ chave: 'rua', nome: null, grupos: montar(daRua) }];
    return MANILHA_SUB_STREETS.map((s) => ({ chave: s.id, nome: s.name, grupos: montar(daRua.filter((d) => chaveTexto(getManilhaSubStreet(d)) === chaveTexto(s.name))) })).filter((s) => s.grupos.length > 0);
  }, [daRua, memoria, busca, doMaior, manilha, ruasDaCaixa, plano]);

  const id = (s: Secao, g: GrupoNumero) => `${s.chave}|${g.numeroChave}`;
  const todas = secoes.flatMap((s) => s.grupos.map((g) => ({ g, id: id(s, g), secao: s, situacao: situacaoDoGrupo(g) })));
  const aFazer = todas.filter((x) => x.situacao === 'falta');
  const voltaram = todas.filter((x) => x.situacao === 'voltou');
  const feitas = todas.filter((x) => x.situacao === 'feita');
  const aberta = escolhida === null || (escolhida && !todas.some((x) => x.id === escolhida)) ? aFazer[0]?.id : escolhida;

  const outrasRuas = ruas.map((r) => ({ r, n: contarPacotes(pacotesDaRua(pacotes, r)).pendentes })).filter((x) => x.n > 0 && chaveTexto(x.r) !== chaveTexto(rua));

  // Comemora só quando os pendentes zeraram porque alguém ENTREGOU; pacote que sai por repasse não é entrega.
  const antes = useRef({ rua, pendentes, feitos: entregues + insucessos });
  useEffect(() => {
    const a = antes.current;
    const feitos = entregues + insucessos;
    antes.current = { rua, pendentes, feitos };
    if (a.rua !== rua || a.pendentes === 0 || pendentes > 0 || total === 0 || feitos <= a.feitos) return;
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const t = setTimeout(() => void confetti({ particleCount: 90, spread: 80, startVelocity: 38, origin: { y: 0.45 }, colors: ['#dcf24a', '#f4efdf', '#c6a878', '#86d39a'], disableForReducedMotion: true }), 350);
    return () => clearTimeout(t);
  }, [rua, pendentes, entregues, insucessos, total]);

  /** Entregou: a próxima parada se abre sozinha e vem para o meio da tela. */
  const proxima = () => {
    setEscolhida(null);
    setTimeout(() => document.querySelector('.rt-parada.aberta')?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 120);
  };

  /** Folha aberta mostra o pacote de AGORA: enquanto ela está na tela o HUB pode confirmar a etiqueta dele. */
  const vivos = useMemo(() => entregando?.l.map((x) => pacotes.find((p) => p.id_entrega === x.id_entrega) ?? x) ?? [], [entregando, pacotes]);

  const acoes: AcoesDaParada = {
    onEntregar: (p, modo) => setEntregando({ l: [p], modo }),
    onEntregarJuntos: (l) => setEntregando({ l, modo: 'entrega' }),
    onCorrigir: setCorrigindo,
    onExcluir: (p) => {
      if (window.confirm(`Tirar o pacote de ${p.nome_destinatario || 'Morador'} da sua lista?${p.hub ? '\n\nEle veio do HUB e volta na próxima conferência. Se não é seu, peça o repasse.' : ''}`)) onExcluir(p.id_entrega);
    },
    onReabrir: (p) => {
      if (window.confirm(`Reabrir ${p.nome_destinatario || 'Morador'}? O pacote volta para a lista do que falta.`)) onMudar(reabrirPacote(p, new Date().toISOString()));
    },
    onConfirmarDestino: (p, destinoId) => {
      const r = confirmarDestino(memoria, p, destinoId, new Date().toISOString());
      atualizar(() => r.memoria);
      onMudar(r.pacote);
      onAvisar('Local confirmado. Da próxima vez o Street já sabe.');
    },
  };
  const parada = (x: (typeof todas)[number]) => <Parada key={x.id} g={x.g} aberta={aberta === x.id} onAbrir={() => setEscolhida(aberta === x.id ? '' : x.id)} a={acoes} />;

  return (
    <div className="rt">
      {pedidas.map((c) => (
        <button key={c.id} type="button" className="rt-porta" onClick={() => setVerMapa({ caixa: c.id, marcar: true })}>
          <Traco d="mapa" /><span><b>Marcar as ruas: {c.nome}</b><small>O Hugo mandou o mapa para você completar</small></span><em>Abrir</em>
        </button>
      ))}
      {caixaNoMapa && mapa.montado && (ruasDaCaixa.length > 1 || caixaNoMapa.pedida) && (
        <button type="button" className="rt-porta" onClick={() => setVerMapa({ caixa: caixaNoMapa.id, marcar: !plano || plano.ordem.length < 2 })}>
          <Traco d="mapa" />
          <span>
            <b>{plano && plano.ordem.length > 1 ? `${plural(plano.ordem.length, 'rua')} em ordem, ${passeio(plano.roteiro.metros)}` : 'Marcar as ruas no mapa'}</b>
            <small>{plano?.faltam.length ? `${plural(plano.faltam.length, 'rua de hoje não está', 'ruas de hoje não estão')} no mapa` : plano ? 'A lista já segue o caminho' : 'Assim a lista segue o caminho mais curto'}</small>
          </span>
          <em>{plano?.faltam.length ? 'Marcar' : 'Ver'}</em>
        </button>
      )}
      {verMapa && (
        <TelaDoMapa
          caixaId={verMapa.caixa} m={mapa} marcarJa={verMapa.marcar} plano={verMapa.caixa === caixaNoMapa?.id ? plano : null} hoje={verMapa.caixa === caixaNoMapa?.id ? deHoje : []}
          onFechar={() => setVerMapa(null)}
          onAbrirRua={(nome) => {
            setVerMapa(null);
            const s = secoes.find((x) => x.nome && idLogradouro(x.nome) === idLogradouro(nome));
            const g = s?.grupos.find((x) => situacaoDoGrupo(x) === 'falta');
            if (s && g) setEscolhida(id(s, g));
            setTimeout(() => document.getElementById(`rua-${idLogradouro(nome).replace(/ /g, '-')}`)?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 150);
          }}
        />
      )}
      {total > 6 && (
        <div className="rt-busca">
          <label><Traco d="lupa" /><input type="search" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Número, nome ou código" aria-label="Buscar número, nome ou código" /></label>
          <button type="button" className="rt-ordem" onClick={() => setDoMaior(!doMaior)} aria-label={doMaior ? 'Do maior número para o menor' : 'Do menor número para o maior'}>{doMaior ? '9 → 1' : '1 → 9'}</button>
        </div>
      )}

      {secoes.map((s) => {
        const l = aFazer.filter((x) => x.secao === s);
        if (l.length === 0) return null;
        return (
          <section key={s.chave} id={`rua-${s.chave.replace(/ /g, '-')}`} style={{ scrollMarginTop: '11rem' }}>
            {s.nome && <h2 className="rt-secao">{s.ordem && <i className="ordem" style={{ fontStyle: 'normal' }}>{s.ordem}</i>}{s.nome}<span>{plural(l.length, 'parada')}</span></h2>}
            <ul className="rt-paradas">{l.map(parada)}</ul>
          </section>
        );
      })}

      {total === 0 ? (
        <div className="rt-fim">
          <h2>Nada na {rua.replace(/^Rua /, '')}</h2>
          <p>{outrasRuas.length ? `Tem pacote em ${outrasRuas[0].r}.` : 'Quando a rota sair no HUB, os pacotes chegam sozinhos.'}</p>
          {outrasRuas.length > 0 ? <button type="button" className="rt-forte" onClick={() => onRua(outrasRuas[0].r)}>Ir para {outrasRuas[0].r.replace(/^Rua /, '')}</button> : <button type="button" className="rt-forte" onClick={() => onGuardando(true)}><Traco d="mais" />Guardar um pacote</button>}
        </div>
      ) : pendentes === 0 && !busca ? (
        <div className="rt-fim">
          <Traco d="certo" />
          <h2>Rua pronta</h2>
          <p>{plural(entregues, 'entregue')}{insucessos > 0 && `, ${plural(insucessos, 'volta', 'voltam')}`}.{outrasRuas.length > 0 && ` Falta ${outrasRuas.length === 1 ? outrasRuas[0].r : plural(outrasRuas.length, 'rua')}.`}</p>
          {outrasRuas.length > 0 ? <button type="button" className="rt-forte" onClick={() => onRua(outrasRuas[0].r)}>Ir para {outrasRuas[0].r.replace(/^Rua /, '')}</button> : <button type="button" className="rt-forte" onClick={onFecharDia}>Fechar o dia</button>}
        </div>
      ) : (
        todas.length === 0 && <div className="rt-fim"><p>Nada com “{busca}” nesta rua.</p><button type="button" className="rt-fraco" onClick={() => setBusca('')}>Limpar a busca</button></div>
      )}

      {voltaram.length > 0 && <section><h2 className="rt-secao">Não deu<span>{plural(voltaram.length, 'volta', 'voltam')} com você</span></h2><ul className="rt-paradas">{voltaram.map(parada)}</ul></section>}
      {feitas.length > 0 && (
        <section>
          <h2 className="rt-secao">Entregues<span>{plural(feitas.length, 'parada')}</span>{!busca && <button type="button" onClick={() => setVerFeitas(!verFeitas)} aria-expanded={verFeitas}>{verFeitas ? 'Esconder' : 'Ver'}</button>}</h2>
          {(verFeitas || busca) && <ul className="rt-paradas">{feitas.map(parada)}</ul>}
        </section>
      )}

      {guardando && (
        <Guardar rua={rua} ruas={ruas} pacotes={pacotes} onRua={onRua} subRua={subRua} onSubRua={setSubRua} onGuardar={(p) => onAdicionar([p])} onDesfazer={onExcluir} onEtiqueta={() => { onGuardando(false); setCamera(true); }} onLote={() => { onGuardando(false); setLote(true); }} onFechar={() => onGuardando(false)} />
      )}
      {camera && <Etiqueta rua={rua} ruas={ruas} pacotes={pacotes} hub={hub} onGuardar={(p) => onAdicionar([p])} onFechar={() => setCamera(false)} />}
      {corrigindo && (
        <Corrigir
          p={corrigindo}
          onFechar={() => setCorrigindo(null)}
          onSalvar={(c) => {
            const r = corrigirPacote(memoria, corrigindo, { rua: corrigindo.endereco_rua || rua, subRuaManilha: corrigindo.sub_rua_manilha, ...c }, new Date().toISOString());
            atualizar(() => r.memoria);
            onMudar(r.pacote);
            setCorrigindo(null);
            onAvisar(r.pendente ? 'Corrigido. Falta confirmar o local.' : 'Pacote corrigido.');
          }}
        />
      )}
      {lote && (
        <Lote
          onde={manilha ? `${subRua}, Manilha` : rua}
          onFechar={() => setLote(false)}
          onGuardar={(linhas) => {
            const agora = new Date().toISOString();
            const usados = pacotes.map((d) => d.codigo_pacote);
            let mem = memoria;
            let duvidas = 0;
            const salvos = linhas.map((l) => {
              const r = cadastrarPacote(mem, montarPacote({ ...l, rua: manilha ? 'Manilha' : rua, subRuaManilha: manilha ? subRua : undefined }, agora, usados), agora);
              usados.push(r.pacote.codigo_pacote);
              mem = r.memoria;
              if (r.pendente) duvidas++;
              return r.pacote;
            });
            atualizar(() => mem);
            onAdicionar(salvos);
            setLote(false);
            onAvisar(`${plural(salvos.length, 'pacote guardado', 'pacotes guardados')}${duvidas ? `, ${duvidas} para confirmar o local` : ''}.`);
          }}
        />
      )}
      {entregando && (
        <Entregar
          pacotes={vivos}
          modo={entregando.modo}
          destinoId={destinoIdDoPacote(entregando.l[0], daRua, memoria)}
          onFechar={() => setEntregando(null)}
          onPronto={(l) => {
            const nova = entregando.l.some((p) => p.status !== 'entregue' && p.status !== 'concluido');
            l.forEach(onMudar);
            setEntregando(null);
            if (nova) proxima();
          }}
        />
      )}
    </div>
  );
}
