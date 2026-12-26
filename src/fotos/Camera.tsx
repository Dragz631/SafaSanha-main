/**
 * CÂMERA DA ENTREGA — dentro do app. A câmera do celular faria a página ser fechada em aparelho com pouca memória, e a foto
 * se perderia. Aqui é um toque por foto: a câmera já sabe qual é a próxima e a foto é guardada no instante do clique.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { filaDeFotos, useFotos } from './fila';
import { type FotoPronta, prepararArquivo, prepararFoto } from './imagem';
import { useCamera } from './useCamera';
import { NITIDEZ_MINIMA, type TipoFoto, provaDoPacote } from './tipos';
import './fotos.css';

export interface AlvoDaFoto {
  hubId: string;
  nome: string;
  endereco: string;
}

interface Passo {
  tipos: TipoFoto[];
  pacotes: string[];
  titulo: string;
  dica: string;
}

const NOME: Record<TipoFoto, string> = { pacote: 'Etiqueta', local: 'Lugar', entrada: 'Entrada' };

/** O que falta fotografar, na ordem. No lote, o lugar vale para todos e depois vem a etiqueta de cada um. */
function passosQueFaltam(alvos: AlvoDaFoto[], tem: (id: string) => Record<TipoFoto, boolean>, junta: boolean): Passo[] {
  const todos = alvos.map((a) => a.hubId);
  const semPacote = alvos.filter((a) => !tem(a.hubId).pacote);
  const semLocal = alvos.filter((a) => !tem(a.hubId).local);
  if (junta) {
    if (semPacote.length === 0 && semLocal.length === 0) return [];
    return [{ tipos: ['pacote', 'local'], pacotes: todos, titulo: 'Tudo numa foto', dica: alvos.length > 1 ? 'Todas as etiquetas aparecendo, no lugar onde ficaram' : 'A etiqueta aparecendo, no lugar onde o pacote ficou' }];
  }
  const local: Passo[] = semLocal.length ? [{ tipos: ['local'], pacotes: semLocal.map((a) => a.hubId), titulo: alvos.length > 1 ? `Lugar, os ${alvos.length} juntos` : 'Lugar', dica: 'O pacote onde ficou, com a porta aparecendo' }] : [];
  const etiquetas: Passo[] = semPacote.map((a) => ({ tipos: ['pacote'], pacotes: [a.hubId], titulo: alvos.length > 1 ? `Etiqueta de ${a.nome.split(' ')[0]}` : 'Etiqueta', dica: 'Chega perto até dar para ler o número' }));
  return alvos.length > 1 ? [...local, ...etiquetas] : [...etiquetas, ...local];
}

export function Camera({ alvos, ajudanteId, concluida, onFechar }: { alvos: AlvoDaFoto[]; ajudanteId: string; concluida: boolean; onFechar: () => void }) {
  const { video, semCamera, pronta, onPronta, luz, acender } = useCamera();
  const [junta, setJunta] = useState(false);
  const [entrada, setEntrada] = useState(false);
  const [duvida, setDuvida] = useState<{ foto: FotoPronta; passo: Passo; url: string } | null>(null);
  const [ocupada, setOcupada] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [clique, setClique] = useState(0);
  const { fotos } = useFotos();

  const ids = useMemo(() => new Set(alvos.map((a) => a.hubId)), [alvos]);
  const daqui = fotos.filter((f) => f.estado !== 'recusada' && f.deQuem.some((p) => ids.has(p)));
  const passos = passosQueFaltam(alvos, (id) => provaDoPacote(fotos, id).tem, junta);
  const passo: Passo | undefined = entrada
    ? { tipos: ['entrada'], pacotes: alvos.map((a) => a.hubId), titulo: 'Entrada', dica: 'A porta ou o número da casa' }
    : passos[0];

  // Tirou tudo o que faltava: a câmera sai da frente sozinha.
  const acabou = !passo && !duvida && !ocupada;
  useEffect(() => {
    if (!acabou) return;
    const t = window.setTimeout(onFechar, 650);
    return () => window.clearTimeout(t);
  }, [acabou, onFechar]);

  const guardar = useCallback(
    async (f: FotoPronta, p: Passo) => {
      try {
        await filaDeFotos.guardar({ ajudanteId, pacotes: p.pacotes, tipos: p.tipos, arquivo: f.arquivo, concluida });
        setEntrada(false);
        setErro(null);
      } catch {
        setErro('O celular está sem espaço para guardar a foto. Libere espaço e tire de novo.');
      }
    },
    [ajudanteId, concluida],
  );

  const receber = async (preparar: () => Promise<FotoPronta>) => {
    if (!passo || ocupada) return;
    setOcupada(true);
    try {
      const f = await preparar();
      navigator.vibrate?.(25);
      setClique((n) => n + 1);
      if (passo.tipos.includes('pacote') && f.nitidez < NITIDEZ_MINIMA) setDuvida({ foto: f, passo, url: URL.createObjectURL(f.arquivo) });
      else await guardar(f, passo);
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupada(false);
    }
  };
  const resolver = async (usar: boolean) => {
    if (!duvida) return;
    if (usar) await guardar(duvida.foto, duvida.passo);
    URL.revokeObjectURL(duvida.url);
    setDuvida(null);
  };
  return createPortal(
    <div className="cam" role="dialog" aria-modal="true" aria-label="Fotos da entrega">
      <header>
        <button type="button" className="cam-fechar" onClick={onFechar} aria-label="Fechar a câmera"><X /></button>
        <p>{alvos.length > 1 ? `${alvos.length} pacotes` : alvos[0]?.nome}<span>{alvos[0]?.endereco}</span></p>
        {passo && !duvida && <DaGaleria ocupada={ocupada} onFoto={(f) => void receber(() => prepararArquivo(f))} />}
        {luz !== null && <button type="button" className={luz ? 'ligada' : ''} onClick={acender} aria-pressed={luz} aria-label="Lanterna"><Raio /></button>}
      </header>

      <div className="cam-quadro">
        {semCamera ? (
          <div className="cam-sem">
            <p>{semCamera}</p>
            <label className="cam-arquivo">
              Usar a câmera do celular
              <input type="file" accept="image/*" capture="environment" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void receber(() => prepararArquivo(f)); }} />
            </label>
          </div>
        ) : (
          <video ref={video} autoPlay playsInline muted onLoadedData={onPronta} />
        )}
        {clique > 0 && <i key={clique} className="cam-pisca" aria-hidden="true" />}
        {passo && !duvida && (
          <div className={`cam-guia ${passo.tipos.includes('pacote') && !junta ? 'perto' : ''}`} key={passo.titulo + passo.pacotes.join()}>
            <strong>{passo.titulo}</strong>
            <span>{passo.dica}</span>
          </div>
        )}
        {duvida && (
          <div className="cam-duvida">
            <img src={duvida.url} alt="Foto que saiu tremida" />
            <div>
              <strong>Ficou tremida</strong>
              <span>Dá para ler o número?</span>
              <button type="button" className="cam-forte" onClick={() => void resolver(false)}>Tirar outra</button>
              <button type="button" onClick={() => void resolver(true)}>Dá, usar esta</button>
            </div>
          </div>
        )}
        {acabou && <div className="cam-feito" aria-live="polite"><Certo />{daqui.some((f) => f.estado === 'na_fila') ? 'Já está indo' : 'Fotos guardadas'}</div>}
      </div>

      {erro && <p className="cam-erro" role="alert">{erro}</p>}

      <footer>
        <ol className="cam-tira" aria-label="Fotos tiradas">
          {daqui.map((f) => <Miniatura key={f.id} foto={f} />)}
          {passos.slice(entrada ? 0 : 1, 5).map((p, i) => <li key={`falta-${i}`} className="falta"><span>{p.tipos.map((t) => NOME[t]).join(' e ')}</span></li>)}
        </ol>
        <div className="cam-controles">
          <button type="button" onClick={() => setJunta((j) => !j)} aria-pressed={junta} className={junta ? 'ligada' : ''} disabled={passos.length === 0}>Uma foto<br />pega tudo</button>
          <button type="button" className="cam-disparo" onClick={() => video.current && void receber(() => prepararFoto(video.current!))} disabled={!passo || !!duvida || ocupada || !pronta || !!semCamera} aria-label={passo ? `Tirar foto: ${passo.titulo}` : 'Tirar foto'} />
          <button type="button" onClick={() => setEntrada((e) => !e)} aria-pressed={entrada} className={entrada ? 'ligada' : ''}>Foto da<br />entrada</button>
        </div>
      </footer>
    </div>,
    document.body,
  );
}

/** Escolher uma foto que já está no celular. Sem `capture`, o aparelho abre a galeria em vez da câmera. */
export function DaGaleria({ ocupada, onFoto }: { ocupada: boolean; onFoto: (f: File) => void }) {
  return (
    <label className="cam-galeria" aria-busy={ocupada}>
      <Desenho d="M4 5h16v14H4zM4 16l4.500-4.500 3.500 3.500 3-3 5 5M15.500 9h.01" />
      {ocupada ? 'Abrindo…' : 'Galeria'}
      <input type="file" accept="image/*" disabled={ocupada} aria-label="Escolher foto da galeria" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFoto(f); }} />
    </label>
  );
}

/** Endereço local de uma foto guardada, solto quando a tela não usa mais. */
export function useMiniatura(arquivo: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!arquivo) return setUrl(null);
    const u = URL.createObjectURL(arquivo);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [arquivo]);
  return url;
}

function Miniatura({ foto }: { foto: ReturnType<typeof useFotos>['fotos'][number] }) {
  const url = useMiniatura(foto.arquivo);
  const nome = foto.tipos.map((t) => NOME[t]).join(' e ');
  const podeTirar = foto.estado === 'rascunho' || foto.estado === 'na_fila';
  return (
    <li>
      <button type="button" disabled={!podeTirar} onClick={() => void filaDeFotos.apagar(foto.id)} aria-label={podeTirar ? `Tirar de novo: ${nome}` : `${nome} enviada`}>
        {url ? <img src={url} alt="" /> : <Certo />}
        <span>{nome}</span>
        {podeTirar && <i aria-hidden="true"><X /></i>}
      </button>
    </li>
  );
}

export const Desenho = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>;
export const X = () => <Desenho d="M6 6l12 12M18 6L6 18" />;
export const Certo = () => <Desenho d="M5 12.5l4.5 4.500L19 7.5" />;
const Raio = () => <Desenho d="M13 3L5 13.500h6L10.5 21 19 10h-6.200z" />;
export const Aviao = () => <Desenho d="M21 4L3 11.500l6 2.200M21 4l-3 15-9-5.300M21 4L9 13.700V20l3.2-3.8" />;
export const Maquina = () => <Desenho d="M4 8h3.500L9 5.500h6L16.5 8H20v11H4zM12 10.500a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" />;
