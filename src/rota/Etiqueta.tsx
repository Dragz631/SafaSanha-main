/**
 * FOTO DA ETIQUETA → CARD. O código de barras sai na hora; o resto se preenche do jeito mais rápido que der:
 * o HUB já conhece o código? Então nem lê o endereço. O nome já é conhecido na rua? Completa pela memória.
 * O ajudante sempre vê antes de guardar, e o que ele digitou nunca é trocado pela leitura.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DAILY_STREET_CARDS, MANILHA_SUB_STREETS } from '../data/cajuStreets';
import { cadastrarPacote, montarPacote } from '../domain/cadastro';
import { textoComplemento } from '../domain/endereco';
import { idLogradouro } from '../domain/logradouro';
import { type MemoriaOperacional, destinosDasRuas, entradasDoDestino } from '../domain/memoria';
import { ehAreaManilha } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import { NOME_DA_TRANSPORTADORA, type Transportadora, escolherCodigo, interpretarEtiqueta } from '../etiqueta/interpretar';
import { leitor } from '../etiqueta/leitor';
import { DaGaleria, Desenho, X } from '../fotos/Camera';
import { filaDeFotos } from '../fotos/fila';
import { prepararArquivo, prepararFoto } from '../fotos/imagem';
import { useCamera } from '../fotos/useCamera';
import { useMemoria } from '../state/MemoriaContext';
import type { DeliveryData } from '../types';
import { gravarJSON, lerJSON } from '../utils/persistencia';
import { Numero, Traco, plural } from './pecas';

export interface HubDaEtiqueta {
  ajudanteId: string;
  /** null = sem contato agora (segue lendo a foto). */
  consultar: (transportadora: Transportadora, codigo: string) => Promise<{ conhecido: boolean; dados: Partial<Campos & { destinatario: string }> | null; impedimento: string | null } | null>;
}

interface Campos {
  rua: string;
  numero: string;
  complemento: string;
  nome: string;
}
const VAZIO: Campos = { rua: '', numero: '', complemento: '', nome: '' };
/** Letra pequena precisa de mais pontos que a foto que viaja para o HUB. */
const LADO_PARA_LER = 1600;
/** A etiqueta pode ser de uma rua que a pessoa não marcou hoje: a leitura procura em todas as que o Street conhece. */
const TODAS_AS_RUAS = [...DAILY_STREET_CARDS.filter((c) => c.type !== 'associacao' && !ehAreaManilha(c.streetName)).map((c) => c.streetName), ...MANILHA_SUB_STREETS.map((s) => s.name)];
const CEPS = 'logiscan_cep_rua_v1';

/** O nome lido já é de alguém conhecido, em um endereço só? Então o Street completa o que faltou. */
export function quemE(memoria: MemoriaOperacional, ruas: string[], lido: Campos): Campos | null {
  const nome = chaveTexto(lido.nome);
  if (nome.split(' ').length < 2) return null;
  const achados = destinosDasRuas(memoria, (lido.rua ? [lido.rua] : ruas).map(chaveTexto)).flatMap((d) =>
    entradasDoDestino(d).filter((e) => chaveTexto(e.nome) === nome).map((e) => ({ rua: d.ruaNome, numero: d.numeroNome, complemento: textoComplemento(d.contextoNome, e.unidadeRotulo), nome: e.nome! })));
  if (achados.length !== 1 || (lido.numero && chaveTexto(lido.numero) !== chaveTexto(achados[0].numero))) return null;
  return achados[0];
}

interface Leitura {
  foto: Blob;
  url: string;
  codigo: { codigo: string; transportadora: Transportadora } | null;
  lendo: boolean;
  /** De onde veio o endereço. */
  fonte: 'hub' | 'memoria' | 'foto' | null;
  impedimento: string | null;
  repetido: DeliveryData | null;
  cep: string;
}

export function Etiqueta({ ruas, rua, pacotes, hub, onGuardar, onFechar }: { ruas: string[]; rua: string; pacotes: DeliveryData[]; hub: HubDaEtiqueta | null; onGuardar: (p: DeliveryData) => void; onFechar: () => void }) {
  const { memoria, atualizar } = useMemoria();
  const cam = useCamera();
  const [l, setL] = useState<Leitura | null>(null);
  const [campos, setCampos] = useState<Campos>(VAZIO);
  const mexidos = useRef(new Set<keyof Campos>());
  const vez = useRef(0);
  const [erro, setErro] = useState<string | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [feitos, setFeitos] = useState<{ n: number; ultimo: string }>({ n: 0, ultimo: '' });

  const comuns = ruas.filter((r) => !ehAreaManilha(r));
  const escolhas = [...comuns, ...(ruas.some(ehAreaManilha) ? MANILHA_SUB_STREETS.map((s) => s.name) : [])];
  useEffect(() => {
    void leitor().aquecer().catch(() => undefined);
    return () => void vez.current++;
  }, []);

  const preencher = (c: Partial<Campos>) => setCampos((a) => {
    const n = { ...a };
    for (const k of Object.keys(VAZIO) as (keyof Campos)[]) if (c[k] && !mexidos.current.has(k)) n[k] = c[k]!;
    return n;
  });
  const digitar = (k: keyof Campos, v: string) => {
    mexidos.current.add(k);
    setCampos((a) => ({ ...a, [k]: v }));
  };
  const proxima = () => {
    vez.current++;
    if (l) URL.revokeObjectURL(l.url);
    setL(null);
    setCampos(VAZIO);
    mexidos.current.clear();
  };

  const ler = async (tirar: (lado?: number) => Promise<{ arquivo: Blob }>) => {
    if (ocupada) return;
    setOcupada(true);
    setErro(null);
    const minha = ++vez.current;
    const mudar = (m: Partial<Leitura>) => minha === vez.current && setL((a) => a && { ...a, ...m });
    try {
      const [grande, foto] = [await tirar(LADO_PARA_LER), await tirar()];
      navigator.vibrate?.(25);
      setL({ foto: foto.arquivo, url: URL.createObjectURL(foto.arquivo), codigo: null, lendo: true, fonte: null, impedimento: null, repetido: null, cep: '' });
      setOcupada(false);
      const { codigos, giro } = await leitor().codigos(grande.arquivo);
      const codigo = escolherCodigo(codigos);
      const repetido = codigo ? (pacotes.find((p) => p.codigo_pacote.toUpperCase() === codigo.codigo) ?? null) : null;
      mudar({ codigo, repetido, lendo: !repetido });
      if (repetido) return;
      if (codigo && hub) {
        const r = await Promise.race([hub.consultar(codigo.transportadora, codigo.codigo), new Promise<null>((ok) => setTimeout(() => ok(null), 2500))]);
        if (minha !== vez.current) return;
        if (r?.impedimento) return mudar({ impedimento: r.impedimento, lendo: false });
        if (r?.dados?.rua && r.dados.numero) {
          preencher({ ...r.dados, nome: r.dados.destinatario });
          return mudar({ fonte: 'hub', lendo: false });
        }
      }
      const lido = interpretarEtiqueta(await leitor().texto(grande.arquivo, giro), [...new Set([...escolhas, ...TODAS_AS_RUAS])]);
      if (minha !== vez.current) return;
      if (!lido.rua && lido.cep) lido.rua = lerJSON<Record<string, string>>(CEPS, {})[lido.cep] ?? '';
      const conhecido = quemE(memoria, escolhas, lido);
      preencher(conhecido ?? lido);
      mudar({ fonte: conhecido ? 'memoria' : lido.rua || lido.nome ? 'foto' : null, lendo: false, cep: lido.cep });
    } catch (e) {
      setOcupada(false);
      mudar({ lendo: false });
      setErro((e as Error).message);
    }
  };

  const guardar = async () => {
    if (!l || !campos.numero.trim() || !campos.rua) return;
    const agora = new Date().toISOString();
    const sub = MANILHA_SUB_STREETS.find((s) => idLogradouro(s.name) === idLogradouro(campos.rua));
    const base = montarPacote({ ...campos, rua: sub ? 'Manilha' : campos.rua, subRuaManilha: sub?.name, codigo: l.codigo?.codigo, origem: 'ocr_ai' }, agora, pacotes.map((p) => p.codigo_pacote));
    const r = cadastrarPacote(memoria, base, agora);
    const p: DeliveryData = hub && l.codigo ? { ...r.pacote, etiqueta: { transportadora: l.codigo.transportadora, ajudante_id: hub.ajudanteId, cep: l.cep || undefined } } : r.pacote;
    atualizar(() => r.memoria);
    if (l.cep) gravarJSON(CEPS, { ...lerJSON<Record<string, string>>(CEPS, {}), [l.cep]: campos.rua });
    onGuardar(p);
    navigator.vibrate?.(40);
    setFeitos((f) => ({ n: f.n + 1, ultimo: `${p.numero_casa}, ${p.nome_destinatario}` }));
    // A mesma foto já vale como a da etiqueta na hora da entrega.
    if (p.etiqueta) await filaDeFotos.guardar({ ajudanteId: p.etiqueta.ajudante_id, pacotes: [p.id_entrega], tipos: ['pacote'], arquivo: l.foto, concluida: false }).catch(() => undefined);
    proxima();
  };

  const parado = l?.repetido || l?.impedimento;
  const opcoes = campos.rua && !escolhas.some((r) => idLogradouro(r) === idLogradouro(campos.rua)) ? [campos.rua, ...escolhas] : escolhas;
  return createPortal(
    <div className={`cam rt-etq ${l ? 'com-ficha' : ''}`} role="dialog" aria-modal="true" aria-label="Ler etiquetas">
      <header>
        <button type="button" className="cam-fechar" onClick={onFechar} aria-label="Fechar a câmera"><X /></button>
        <p>Etiquetas<span>{feitos.n ? `${plural(feitos.n, 'guardada')}. Última: ${feitos.ultimo}` : 'Qualquer transportadora'}</span></p>
        {!l && <DaGaleria ocupada={ocupada} onFoto={(f) => void ler((lado) => prepararArquivo(f, lado))} />}
        {cam.luz !== null && <button type="button" className={cam.luz ? 'ligada' : ''} onClick={() => void cam.acender()} aria-pressed={cam.luz} aria-label="Lanterna"><Desenho d="M13 3L5 13.500h6L10.5 21 19 10h-6.200z" /></button>}
      </header>
      <div className="cam-quadro">
        {cam.semCamera ? (
          <div className="cam-sem"><p>{cam.semCamera}</p><label className="cam-arquivo">Usar a câmera do celular<input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void ler((lado) => prepararArquivo(f, lado)); }} /></label></div>
        ) : (
          <video ref={cam.video} autoPlay playsInline muted onLoadedData={cam.onPronta} />
        )}
        {l && <img className="rt-etq-foto" src={l.url} alt="Etiqueta fotografada" />}
        {l?.lendo && <i className="rt-etq-luz" aria-hidden="true" />}
        {!l && !cam.semCamera && <div className="cam-guia perto"><strong>Encha o quadro com a etiqueta</strong><span>O código e o endereço aparecendo</span></div>}
      </div>
      {erro && <p className="cam-erro" role="alert">Não consegui ler: {erro}. Dá para preencher à mão.</p>}
      {!l ? (
        <footer><div className="cam-controles"><span /><button type="button" className="cam-disparo" onClick={() => void ler((lado) => prepararFoto(cam.video.current!, lado))} disabled={ocupada || !cam.pronta || !!cam.semCamera} aria-label="Tirar foto da etiqueta" /><span /></div></footer>
      ) : (
        <form className="rt rt-ficha" onSubmit={(e) => { e.preventDefault(); void guardar(); }}>
          <div className="rt-ficha-topo">
            <Numero n={l.repetido?.numero_casa || campos.numero || '?'} key={l.repetido?.numero_casa || campos.numero} />
            <span className="rt-quem">
              <b>{l.codigo?.codigo ?? (l.lendo ? 'Lendo o código' : 'Sem código')}</b>
              <span>{l.codigo ? NOME_DA_TRANSPORTADORA[l.codigo.transportadora] : !l.lendo && 'Tire outra mais de perto, ou guarde assim mesmo'}{!parado && (l.lendo ? l.codigo && ', lendo o endereço' : l.fonte === 'hub' ? ', o HUB já conhece' : l.fonte === 'memoria' ? ', você já conhece' : l.codigo && (!campos.rua || !campos.numero) && ', falta completar')}</span>
            </span>
          </div>
          {parado ? (
            <p className="rt-ficha-aviso">{l.repetido ? `Já está na sua lista: ${l.repetido.nome_destinatario}, ${l.repetido.endereco_rua} ${l.repetido.numero_casa}.` : `Não dá para guardar: ${l.impedimento}.`}</p>
          ) : (
            <>
              <label>Rua<select value={campos.rua} onChange={(e) => digitar('rua', e.target.value)}><option value="">Escolha a rua</option>{opcoes.map((r) => <option key={r}>{r}</option>)}</select></label>
              <div>
                <label>Número<input type="text" inputMode="numeric" value={campos.numero} onChange={(e) => digitar('numero', e.target.value)} /></label>
                <label>Complemento<input type="text" value={campos.complemento} onChange={(e) => digitar('complemento', e.target.value)} /></label>
              </div>
              <label>Nome<input type="text" value={campos.nome} onChange={(e) => digitar('nome', e.target.value)} /></label>
            </>
          )}
          <div className="rt-botoes">
            {parado ? <button type="button" className="rt-forte" onClick={proxima}>Ler a próxima</button> : (
              <>
                <button type="button" className="rt-fraco" onClick={proxima}>Tirar outra</button>
                <button type="submit" className="rt-forte" disabled={!campos.rua || !campos.numero.trim()}><Traco d="mais" />Guardar</button>
              </>
            )}
          </div>
        </form>
      )}
    </div>,
    document.body,
  );
}
