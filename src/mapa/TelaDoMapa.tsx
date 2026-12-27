/**
 * O MAPA DA REGIÃO na mão do ajudante. Duas coisas: marcar onde ficam as ruas que o mapa público não tem, e ver a ordem de
 * passar por elas. Marcou uma, a próxima que falta já fica na mira.
 */
import confetti from 'canvas-confetti';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { type Ponto, distancia } from '../domain/mapa';
import { type Plano, doGps, localizar } from '../domain/mapaDaCaixa';
import { idLogradouro } from '../domain/logradouro';
import { chaveTexto } from '../domain/texto';
import { Traco, plural } from '../rota/pecas';
import type { MapaDoAjudante } from './estado';
import { type ControleDoQuadro, Quadro } from './Quadro';

export interface RuaDeHoje { nome: string; pacotes: number; faltam: number; casas: string[] }
type Alvo = { tipo: 'rua' | 'via'; id: string; nome: string | null; ponto: Ponto };

export const passeio = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`);

export function TelaDoMapa({ caixaId, m, plano, hoje, marcarJa, onAbrirRua, onFechar }: {
  caixaId: string; m: MapaDoAjudante; plano: Plano | null; hoje: RuaDeHoje[]; marcarJa: boolean; onAbrirRua: (nome: string) => void; onFechar: () => void;
}) {
  const caixa = m.hub.caixas.find((c) => c.id === caixaId);
  const quadro = useRef<ControleDoQuadro>(null);
  const [aba, setAba] = useState<'ordem' | 'marcar'>(marcarJa || hoje.length === 0 ? 'marcar' : 'ordem');
  const [marcando, setMarcando] = useState<string | null>(null);
  const [pontos, setPontos] = useState<Ponto[]>([]);
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  const [vista, setVista] = useState<string | null>(null);
  const [outra, setOutra] = useState('');
  const [recado, setRecado] = useState<string | null>(null);
  const [gps, setGps] = useState<'desligado' | 'procurando' | 'negado' | 'ligado'>('desligado');
  const [eu, setEu] = useState<{ ponto: Ponto; erro: number } | null>(null);

  const onde = useMemo(() => (caixa && m.montado ? localizar(caixa.ruas, m.montado, m.hub.apelidos, caixa.area) : []), [caixa, m.montado, m.hub.apelidos]);
  const temHoje = (nome: string) => hoje.find((h) => chaveTexto(h.nome) === chaveTexto(nome))?.faltam ?? 0;
  const falta = onde.filter((o) => !o.rua).sort((a, b) => temHoje(b.nome) - temHoje(a.nome) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const prontas = onde.length - falta.length;
  const bairro = useMemo(() => {
    const b = m.base?.bairros.find((x) => caixa && chaveTexto(x.n) === chaveTexto(caixa.nome));
    return caixa?.area ?? (b ? Array.from({ length: b.p.length / 2 }, (_, i): Ponto => [b.p[i * 2], b.p[i * 2 + 1]]) : null);
  }, [m.base, caixa]);

  // Chegou: enquadra a região. Depois quem manda no mapa é o dedo.
  const enquadrar = () => {
    const l = bairro ?? onde.flatMap((o) => o.rua?.linhas.flat() ?? []);
    if (!l.length) return;
    // Folga à direita: os botões do mapa ficam em cima desse lado.
    const xs = l.map((p) => p[0]);
    const [a, b] = [Math.min(...xs), Math.max(...xs)];
    quadro.current?.irPara([...l, [b + (b - a) * 0.2, l[0][1]]]);
  };
  const pronto = !!m.montado && !!caixa;
  useEffect(() => { if (pronto) enquadrar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [pronto]);

  useEffect(() => {
    if (gps === 'desligado' || gps === 'negado') return;
    if (!navigator.geolocation) return setGps('negado');
    const id = navigator.geolocation.watchPosition(
      (p) => { setEu({ ponto: doGps(p.coords.latitude, p.coords.longitude), erro: p.coords.accuracy }); setGps('ligado'); },
      (e) => { if (e.code === 1) { setGps('negado'); setEu(null); } },
      { enableHighAccuracy: true, maximumAge: 2000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [gps === 'desligado' || gps === 'negado']);

  // Mapa completo: comemora quando a última foi marcada AGORA, não ao abrir um que já estava pronto.
  const antes = useRef<number | null>(null);
  useEffect(() => {
    if (!pronto) return;
    if (antes.current !== null && antes.current > 0 && falta.length === 0) {
      void confetti({ particleCount: 110, spread: 90, startVelocity: 40, origin: { y: 0.5 }, zIndex: 80, colors: ['#dcf24a', '#f4efdf', '#c6a878', '#86d39a'], disableForReducedMotion: true });
      setRecado('Mapa completo. A ordem já conta com todas as ruas.');
    }
    antes.current = falta.length;
  }, [pronto, falta.length]);
  useEffect(() => {
    if (!recado) return;
    const t = setTimeout(() => setRecado(null), 4500);
    return () => clearTimeout(t);
  }, [recado]);
  useEffect(() => {
    const o = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = o; };
  }, []);

  const largar = () => { setMarcando(null); setPontos([]); setAlvo(null); };
  const mirar = (nome: string) => { largar(); setMarcando(nome); setVista(null); };
  const guardar = (acao: Parameters<MapaDoAjudante['fazer']>[1]) => {
    m.fazer(caixaId, acao);
    const nome = marcando!;
    setRecado(`${nome} está no mapa.`);
    // Já deixa a próxima na mira: marcar dezesseis becos não pode custar dezesseis voltas à lista.
    const proxima = falta.find((f) => f.nome !== nome && temHoje(f.nome) > 0) ?? falta.find((f) => f.nome !== nome);
    largar();
    if (proxima) setMarcando(proxima.nome);
  };
  const ponto = (p: Ponto) => { setAlvo(null); setPontos((l) => (l.length && distancia(l[l.length - 1], p) < 1 ? l : [...l, p])); };

  if (!caixa) return null;
  const ruaDe = (nome: string) => onde.find((o) => chaveTexto(o.nome) === chaveTexto(nome))?.rua ?? null;
  const daCaixa = new Set(onde.flatMap((o) => (o.rua ? [o.rua.id] : [])));
  const vistaRua = vista ? ruaDe(vista) : null;
  const ordem = plano?.roteiro.ordem ?? [];
  const feita = (id: string) => hoje.filter((h) => ruaDe(h.nome)?.id === id).every((h) => h.faltam === 0);
  const minha = vistaRua && (m.hub.desenhadas.find((d) => d.id === vistaRua.id && m.hub.minhas.includes(d.id))?.id ?? (m.hub.minhas.includes(vistaRua.id) ? vistaRua.id : undefined));
  const apelidoMeu = vista ? m.hub.minhas.find((k) => k === `apelido:${idLogradouro(vista)}`) : undefined;
  const podeTirar = apelidoMeu ?? minha;
  const casas = m.hub.casas;

  return createPortal(
    <div className="mp rt-folha" role="dialog" aria-modal="true" aria-label={`Mapa: ${caixa.nome}`}>
      <header className="mp-topo">
        <button type="button" onClick={onFechar} aria-label="Fechar o mapa"><Traco d="x" /></button>
        <div>
          <h2>{caixa.nome}</h2>
          <p><b>{prontas}</b> de {onde.length} ruas no mapa{m.naFila > 0 && ` · ${m.naFila} para enviar`}</p>
          <i className="mp-barra" aria-hidden="true"><i style={{ transform: `scaleX(${onde.length ? prontas / onde.length : 0})` }} /></i>
        </div>
      </header>

      <div className="mp-quadro">
        {m.base && m.montado ? (
          <Quadro
            base={m.base} controle={quadro} area={bairro} casas={casas} destaque={alvo?.tipo === 'via' ? alvo.id : null} rascunho={pontos} eu={eu}
            ruas={m.montado.ruas.map((rua) => {
              const nossa = daCaixa.has(rua.id);
              return { rua, cor: nossa ? (aba === 'ordem' && ordem.includes(rua.id) ? '#c6a878' : '#8f9a78') : null, forte: rua.id === vistaRua?.id || (alvo?.tipo === 'rua' && alvo.id === rua.id), apagada: !nossa, acende: false };
            })}
            caminho={aba === 'ordem' && plano ? plano.roteiro.passos.flatMap((p) => [...p.ir, ...p.dentro]) : null}
            numeros={aba === 'ordem' ? ordem.map((id, i) => ({ id, n: i + 1, feita: feita(id) })) : []}
            onTocar={(t) => {
              if (marcando) {
                if (pontos.length) return ponto(t.ponto);
                const rua = m.montado!.ruas.find((r) => r.id === t.rua);
                if (rua) return setAlvo({ tipo: 'rua', id: rua.id, nome: rua.nome, ponto: t.ponto });
                if (t.via) return setAlvo({ tipo: 'via', id: t.via, nome: null, ponto: t.ponto });
                return ponto(t.ponto);
              }
              const o = onde.find((x) => x.rua && x.rua.id === t.rua);
              setVista(o?.nome ?? null);
            }}
          />
        ) : <div className="quadro" aria-busy="true"><p>Abrindo o mapa…</p></div>}
        <div className="mp-lado">
          <button type="button" className={gps === 'ligado' ? 'ligado' : ''} aria-label="Onde estou" onClick={() => { if (eu) quadro.current?.irPara([eu.ponto]); else setGps('procurando'); }}><Traco d="alvo" /></button>
          <button type="button" aria-label="Ver a região inteira" onClick={enquadrar}><Traco d="mapa" /></button>
        </div>
        {recado && <p className="mp-recado" role="status">{recado}</p>}
      </div>

      <div className="mp-pe">
        {marcando ? (
          <div className="mp-marcando">
            {alvo ? (
              <>
                <p><b>{marcando}</b>{alvo.nome ? `Você tocou na ${alvo.nome}.` : 'Você tocou num caminho sem nome.'}</p>
                {/* Beco quase sempre nasce em cima de uma rua: ali o provável é "começa aqui". Num caminho sem nome, o provável é ser ele. */}
                {(alvo.nome ? ['comeca', 'e'] : ['e', 'comeca']).map((k, i) => k === 'e' ? (
                  <button key={k} type="button" className={i ? 'rt-fraco' : 'rt-forte'} onClick={() => guardar(alvo.tipo === 'via' ? { tipo: 'via', via: alvo.id, nome: marcando } : { tipo: 'apelido', rua: marcando, igual: alvo.nome! })}>{alvo.nome ? 'É essa mesma rua, com outro nome' : 'É este caminho'}</button>
                ) : (
                  <button key={k} type="button" className={i ? 'rt-fraco' : 'rt-forte'} onClick={() => ponto(alvo.ponto)}>Ela começa aqui</button>
                ))}
              </>
            ) : pontos.length === 0 ? (
              <>
                <p><b>{marcando}</b>Toque nela no mapa. Se não aparece, toque onde ela começa.</p>
                {eu && eu.erro <= 30 && <button type="button" className="rt-forte" onClick={() => ponto(eu.ponto)}>Estou na entrada dela</button>}
              </>
            ) : (
              <>
                <p><b>{marcando}</b>{pontos.length === 1 ? 'Agora toque onde ela termina. Se faz curva, toque em cada curva.' : 'Chegou no fim? Guarde.'}</p>
                {eu && eu.erro <= 30 && <button type="button" className="rt-fraco" onClick={() => ponto(eu.ponto)}>Pôr um ponto onde estou</button>}
                <div className="rt-botoes">
                  <button type="button" className="rt-fraco" onClick={() => setPontos(pontos.slice(0, -1))}>Voltar</button>
                  <button type="button" className="rt-forte" disabled={pontos.length < 2} onClick={() => guardar({ tipo: 'rua', id: `street-${crypto.randomUUID()}`, nome: marcando, pontos: pontos.map(([x, y]): Ponto => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]) })}>Guardar rua</button>
                </div>
              </>
            )}
            <button type="button" className="rt-link" onClick={largar}>{pontos.length ? 'Cancelar' : 'Ver a lista'}</button>
          </div>
        ) : vista && vistaRua ? (
          <div className="mp-marcando">
            <p><b>{vista}</b>{passeio(vistaRua.metros)}{temHoje(vista) ? `, ${plural(temHoje(vista), 'pacote')} para entregar` : ''}{chaveTexto(vistaRua.nome) !== chaveTexto(vista) ? `. No mapa: ${vistaRua.nome}` : ''}</p>
            {temHoje(vista) > 0 && <button type="button" className="rt-forte" onClick={() => onAbrirRua(vista)}>Abrir as casas dela</button>}
            <div className="rt-botoes">
              {temHoje(vista) > 0 && ordem.length > 1 && ordem[0] !== vistaRua.id && <button type="button" className="rt-fraco" onClick={() => { m.comecarPor(caixaId, vista); setRecado(`A rota agora começa na ${vista}.`); setAba('ordem'); setVista(null); }}>Começar por ela</button>}
              {podeTirar && <button type="button" className="rt-fraco" onClick={() => { m.fazer(caixaId, { tipo: 'tirar', alvo: podeTirar }); setRecado(`${vista} saiu do mapa.`); setVista(null); }}>Marquei errado</button>}
            </div>
            <button type="button" className="rt-link" onClick={() => setVista(null)}>Voltar</button>
          </div>
        ) : (
          <>
            {hoje.length > 0 && (
              <div className="mp-abas" role="tablist">
                <button type="button" role="tab" aria-selected={aba === 'ordem'} onClick={() => setAba('ordem')}>Ordem de hoje</button>
                <button type="button" role="tab" aria-selected={aba === 'marcar'} onClick={() => setAba('marcar')}>Marcar ruas{falta.length > 0 && <b>{falta.length}</b>}</button>
              </div>
            )}
            {aba === 'ordem' ? (
              <div className="mp-lista">
                {plano && ordem.length > 0 && <p className="mp-resumo"><b>{passeio(plano.roteiro.metros)}</b> a pé, do começo ao fim{m.comeco[caixaId] && <button type="button" className="rt-link" onClick={() => m.comecarPor(caixaId, null)}>Usar o melhor começo</button>}</p>}
                <ol>
                  {(plano?.ordem ?? []).map((nome) => {
                    const h = hoje.find((x) => chaveTexto(x.nome) === chaveTexto(nome))!;
                    const n = ordem.indexOf(ruaDe(nome)?.id ?? '') + 1;
                    return <li key={nome} className={h.faltam === 0 ? 'feita' : ''}><button type="button" onClick={() => { setVista(nome); const r = ruaDe(nome); if (r) quadro.current?.irPara(r.linhas.flat()); }}><i>{h.faltam === 0 ? <Traco d="certo" /> : n}</i><span><b>{nome}</b><small>{h.casas.length ? `casas ${h.casas.join(', ')}` : 'sem número'}</small></span><em>{h.faltam || ''}</em></button></li>;
                  })}
                </ol>
                {(plano?.faltam.length ?? 0) > 0 && (
                  <>
                    <h3>{plural(plano!.faltam.length, 'rua de hoje', 'ruas de hoje')} fora da ordem</h3>
                    <ul>{plano!.faltam.map((nome) => <li key={nome}><button type="button" onClick={() => { setAba('marcar'); mirar(nome); }}><i>?</i><span><b>{nome}</b><small>ainda não está no mapa</small></span><em className="acao">Marcar</em></button></li>)}</ul>
                  </>
                )}
              </div>
            ) : (
              <div className="mp-lista">
                {gps === 'negado' && <p className="mp-resumo">O celular não liberou a localização. Dá para marcar tocando no mapa.</p>}
                {falta.length > 0 && <ul>{falta.map((o) => <li key={o.nome}><button type="button" onClick={() => mirar(o.nome)}><i>?</i><span><b>{o.nome}</b>{temHoje(o.nome) > 0 && <small>{plural(temHoje(o.nome), 'pacote')} hoje</small>}</span><em className="acao">Marcar</em></button></li>)}</ul>}
                <form onSubmit={(e) => { e.preventDefault(); const n = outra.replace(/\s+/g, ' ').trim(); if (!n) return; setOutra(''); if (ruaDe(n)) { setVista(n); quadro.current?.irPara(ruaDe(n)!.linhas.flat()); } else mirar(n); }}>
                  <input className="rt-campo" value={outra} onChange={(e) => setOutra(e.target.value)} maxLength={120} placeholder="Outro beco ou travessa" aria-label="Outro beco ou travessa" />
                  <button type="submit" className="rt-fraco" disabled={!outra.trim()}>Marcar</button>
                </form>
                {prontas > 0 && <><h3>Já no mapa</h3><ul>{onde.filter((o) => o.rua).map((o) => <li key={o.nome} className="feita"><button type="button" onClick={() => { setVista(o.nome); quadro.current?.irPara(o.rua!.linhas.flat()); }}><i><Traco d="certo" /></i><span><b>{o.nome}</b></span></button></li>)}</ul></>}
              </div>
            )}
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
