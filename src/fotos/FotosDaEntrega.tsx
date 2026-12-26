/** As fotos na tela de confirmar a entrega, o selo no pacote e o aviso de como a fila está indo. */
import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import type { DeliveryData } from '../types';
import { type AlvoDaFoto, Aviao, Camera, Certo, Maquina, X, useMiniatura } from './Camera';
import { useFotos } from './fila';
import { type FotoGuardada, donoDaFoto, idNoHub, provaDoPacote } from './tipos';
import './fotos.css';

const entregue = (d: DeliveryData) => d.status === 'entregue' || d.status === 'concluido';
const alvo = (d: DeliveryData): AlvoDaFoto => ({ hubId: idNoHub(d)!, nome: d.nome_destinatario || 'Morador', endereco: `${d.endereco_rua}, ${d.numero_casa || 'S/N'}${d.complemento ? ` · ${d.complemento}` : ''}` });

/** As fotos valem para estes pacotes? E o que falta? (Pacote cadastrado à mão não tem para onde mandar foto.) */
export function useProva(entregas: DeliveryData[]) {
  const { fotos } = useFotos();
  const doHub = entregas.filter((d) => idNoHub(d));
  const provas = doHub.map((d) => provaDoPacote(fotos, idNoHub(d)!));
  return { temHub: doHub.length > 0, completa: provas.length > 0 && provas.every((p) => p.completa), alguma: provas.some((p) => p.tem.pacote || p.tem.local) };
}

/** `abrirSozinha`: entrega nova começa pela câmera, porque é a primeira coisa que o ajudante faz na porta. */
export function FotosDaEntrega({ entregas, concluida, abrirSozinha = false }: { entregas: DeliveryData[]; concluida: boolean; abrirSozinha?: boolean }) {
  const doHub = useMemo(() => entregas.filter((d) => idNoHub(d)), [entregas]);
  const { fotos } = useFotos();
  const prova = useProva(entregas);
  const [camera, setCamera] = useState(false);
  const chave = doHub.map((d) => d.id_entrega).join(); // o id do HUB pode chegar com a tela aberta; o do celular não muda
  useEffect(() => {
    if (abrirSozinha && chave && !prova.completa) setCamera(true);
    // só na abertura: fechar a câmera sem foto é uma escolha
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abrirSozinha, chave]);
  if (doHub.length === 0) return null;
  const ids = new Set(doHub.map((d) => idNoHub(d)!));
  const minhas = fotos.filter((f) => f.deQuem.some((p) => ids.has(p)));
  return (
    <section className="fde" aria-label="Fotos da entrega">
      {minhas.length > 0 && <ul>{minhas.map((f) => <Quadro key={f.id} foto={f} />)}</ul>}
      {!prova.completa ? (
        <button type="button" className="fde-tirar" onClick={() => setCamera(true)}>
          <Maquina />{prova.alguma ? 'Tirar a foto que falta' : doHub.length > 1 ? `Tirar as fotos dos ${doHub.length}` : 'Tirar as fotos'}
        </button>
      ) : (
        <button type="button" className="fde-mais" onClick={() => setCamera(true)}>Trocar ou tirar mais uma</button>
      )}
      {camera && <Camera alvos={doHub.map(alvo)} ajudanteId={donoDaFoto(doHub[0])} concluida={concluida} onFechar={() => setCamera(false)} />}
    </section>
  );
}

const PAPEL = { pacote: 'Etiqueta', local: 'Lugar', entrada: 'Entrada' } as const;
const COMO_VAI: Record<FotoGuardada['estado'], string> = { rascunho: 'guardada', na_fila: 'na fila', enviada: 'enviada', recusada: 'não serviu' };

function Quadro({ foto }: { foto: FotoGuardada }) {
  const url = useMiniatura(foto.arquivo);
  const { enviando } = useFotos();
  const indo = enviando === foto.id;
  return (
    <li className={foto.estado}>
      <div>{url ? <img src={url} alt="" /> : <Certo />}{indo && <i aria-hidden="true" />}</div>
      <b>{foto.tipos.map((t) => PAPEL[t]).join(' e ')}</b>
      <span>{indo ? 'enviando' : COMO_VAI[foto.estado]}</span>
      {foto.aviso && foto.estado === 'recusada' && <em>{foto.aviso}</em>}
    </li>
  );
}

/** Selo no cartão do pacote entregue: a mãe do Hugo só consegue dar baixa quando ele fica verde. */
export function SeloDaFoto({ entrega }: { entrega: DeliveryData }) {
  const { fotos } = useFotos();
  const id = idNoHub(entrega);
  if (!id || !entregue(entrega)) return null;
  const p = provaDoPacote(fotos, id);
  const [classe, texto] = p.recusada && !p.completa ? ['falta', 'Foto não serviu'] : !p.completa ? ['falta', p.tem.pacote || p.tem.local ? 'Falta uma foto' : 'Sem foto'] : p.indo ? ['indo', 'Foto indo'] : ['foi', 'Foto enviada'];
  return <span className={`fde-selo ${classe}`}>{classe === 'foi' ? <Certo /> : classe === 'indo' ? <Aviao /> : <Maquina />}{texto}</span>;
}

/** O aviso que anda com o ajudante: quantas fotos ainda estão indo e de quem ele esqueceu. */
export function AvisoDasFotos({ entregas }: { entregas: DeliveryData[] }) {
  const { fotos, enviando } = useFotos();
  const [lista, setLista] = useState(false);
  const [camera, setCamera] = useState<DeliveryData | null>(null);
  const [ligado, setLigado] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const f = () => setLigado(navigator.onLine);
    window.addEventListener('online', f);
    window.addEventListener('offline', f);
    return () => {
      window.removeEventListener('online', f);
      window.removeEventListener('offline', f);
    };
  }, []);
  const hoje = new Date().toDateString();
  const esquecidas = entregas.filter((d) => idNoHub(d) && entregue(d) && new Date(d.data_hora_entrega || d.data_hora || 0).toDateString() === hoje && !provaDoPacote(fotos, idNoHub(d)!).completa);
  const naFila = fotos.filter((f) => f.estado === 'na_fila').length;
  // Depois de falhar, dizer "indo" seria mentira: mostra o motivo.
  const presa = enviando ? undefined : fotos.find((f) => f.estado === 'na_fila' && f.tentativas > 1 && f.aviso);
  if (naFila === 0 && esquecidas.length === 0) return null;
  return (
    <>
      <div className="aviso-fotos" role="status">
        {naFila > 0 && (
          <span className={enviando && ligado ? 'indo' : 'espera'}>
            <Aviao />{ligado && presa ? <span className="presa">{naFila === 1 ? '1 foto parada' : `${naFila} fotos paradas`}<small>{presa.aviso}. Tento de novo sozinho.</small></span> : ligado ? `${naFila} ${naFila === 1 ? 'foto indo' : 'fotos indo'}` : `${naFila} ${naFila === 1 ? 'foto guardada' : 'fotos guardadas'}, sem internet`}
          </span>
        )}
        {esquecidas.length > 0 && (
          <button type="button" onClick={() => setLista(true)}><Maquina />{esquecidas.length} sem foto</button>
        )}
      </div>
      {lista && esquecidas.length > 0 && createPortal(
        <div className="sem-foto" role="dialog" aria-modal="true" aria-label="Entregas sem foto" onClick={(e) => e.target === e.currentTarget && setLista(false)}>
          <div>
            <header><h2>Entregas sem foto</h2><button type="button" onClick={() => setLista(false)} aria-label="Fechar"><X /></button></header>
            <p>Sem a foto não dá para dar baixa. Se ainda estiver perto, tira agora.</p>
            <ul>{esquecidas.map((d) => <li key={d.id_entrega}><button type="button" onClick={() => setCamera(d)}><b>{d.nome_destinatario || 'Morador'}</b><span>{alvo(d).endereco}</span><Maquina /></button></li>)}</ul>
          </div>
        </div>,
        document.body,
      )}
      {camera && <Camera alvos={[alvo(camera)]} ajudanteId={donoDaFoto(camera)} concluida onFechar={() => setCamera(null)} />}
    </>
  );
}
