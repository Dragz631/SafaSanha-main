import React, { useState, useEffect, useMemo, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Carimbo } from './rota/Carimbo';
import { DeliveryData } from './types';
import { CAJU_PRIMARY_AREAS, DAILY_STREET_CARDS, MANILHA_SUB_STREETS } from './data/cajuStreets';
import { MemoriaProvider, useMemoria } from './state/MemoriaContext';
import { AvisosDoHub, EntrarNoHub, PainelHub, type PropsDoHub } from './components/PainelHub';
import { type Aba, Barra, Topo } from './rota/Moldura';
import { Associacao } from './rota/Associacao';
import { FecharDia } from './rota/FecharDia';
import { Resumo } from './rota/Resumo';
import { Rota } from './rota/Rota';
import { RuasDoDia } from './rota/RuasDoDia';
import {
  type AjudanteHub,
  type CatalogoRuas,
  type DocumentoCarga,
  type Guardados,
  type ItemSaida,
  acumularSaida,
  cargaDoPerfil,
  chaveRegiao,
  deduplicarPacotesHub,
  detectarEventos,
  encerrarSessao,
  iniciarSessao,
  devolverAFila,
  marcarExportados,
  montarDocumentoEventos,
  nasceuDaEtiqueta,
  podeCarregar,
  receberCarga,
  reencaixar,
  retiradosDaCarga,
  ruasEmRevisao,
  semEncaixe,
  validarCarga,
} from './domain/cargaHub';
import { ehNomeGenerico, memoriaVazia } from './domain/memoria';
import {
  gravarAjudanteDoAparelho,
  gravarApelidosRua,
  gravarCardsDeRegiao,
  gravarGuardados,
  gravarMemoriaSemPerfil,
  gravarSaida,
  lerAjudanteDoAparelho,
  lerApelidosRua,
  lerCardsDeRegiao,
  lerGuardados,
  lerMemoriaSemPerfil,
  lerSaida,
  lerSessaoConta,
  gravarSessaoConta,
} from './utils/hubStorage';
import { filaDeFotos, useFotos } from './fotos/fila';
import { useMapaDoAjudante } from './mapa/estado';
import { vigiarVersao } from './utils/versaoNova';
import { AvisoDasFotos } from './fotos/FotosDaEntrega';
import { ErroTransporte, gravarUrlHub, lerUrlHub, transporteHttp } from './utils/transporteHub';
import { type DadosNovaConta, type SessaoConta, classificarErroConta } from './domain/conta';
import type { RetornoLogin } from './components/LoginHub';
import { cardsDeCaixa, contarPacotes, ehAreaManilha, pacotesDaRua, rotasDoDia, ruaRealDoPacote, statusEntregue } from './domain/ruas';
import { dataLocal } from './domain/data';
import { chaveTexto } from './domain/texto';
import { gravarJSON, lerJSON, useFalhasDeGravacao } from './utils/persistencia';
import { recuperarFotosDaFilaAntiga } from './utils/migracaoFotos';

// Função para normalizar e remover duplicatas na lista de ruas
const normalizeStreetList = (list: string[]): string[] => {
  const map = new Map<string, string>();
  list.forEach((st) => {
    const clean = st?.trim();
    // Filtra travessas de letras da Manilha para não aparecerem como botões soltos no topo
    if (clean && !/^rua\s+[a-k]$/i.test(clean) && !map.has(clean.toLowerCase())) {
      map.set(clean.toLowerCase(), clean);
    }
  });
  return Array.from(map.values());
};

const LOCAL_STORAGE_KEY = 'logiscan_deliveries_prod_v1';
const STREETS_STORAGE_KEY = 'logiscan_today_streets_v5';
const DAILY_CONFIRMED_DATE_KEY = 'safasanha_today_selection_date_v3';
/** Pacote fictício que a versão antiga gravava sozinha no primeiro uso. */
const ID_PACOTE_DEMO = 'del_init_1';

const DEFAULT_STREETS = CAJU_PRIMARY_AREAS;

function carregarPacotes(): DeliveryData[] {
  // Fotos que a versão antiga só guardava na fila do SafaSanhaso voltam para os pacotes (migração única).
  recuperarFotosDaFilaAntiga(LOCAL_STORAGE_KEY);
  const salvos = lerJSON<unknown>(LOCAL_STORAGE_KEY, []);
  if (!Array.isArray(salvos)) return [];
  return (salvos as DeliveryData[]).filter((d) => d && d.id_entrega !== ID_PACOTE_DEMO);
}

function AvisoArmazenamento() {
  const falhas = useFalhasDeGravacao();
  if (falhas.length === 0) return null;
  return (
    <div role="alert" className="sticky top-0 z-40 bg-rose-600 text-white text-xs font-bold px-3 py-2 flex items-start gap-2">
      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
      <span>
        Não foi possível salvar no aparelho (armazenamento cheio ou bloqueado). As últimas alterações podem se perder ao fechar o app.
        Encerre o dia para arquivar as entregas ou libere espaço.
      </span>
    </div>
  );
}

function Conteudo() {
  const [activeTab, setActiveTab] = useState<Aba>(() => {
    try {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'resumo' || tabParam === 'associacao' || tabParam === 'ruas') return tabParam;
    } catch (_e) {}
    return 'ruas';
  });

  const [guardando, setGuardando] = useState(false);
  const [voceAberto, setVoceAberto] = useState(false);
  const [recado, setRecado] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [isCloseDayModalOpen, setIsCloseDayModalOpen] = useState<boolean>(false);

  // Seletor diário de ruas ("Qual as ruas de hoje?") — abre sozinho na primeira vez de cada dia.
  const [isDailyStreetPickerOpen, setIsDailyStreetPickerOpen] = useState<boolean>(() => {
    try {
      if (new URLSearchParams(window.location.search).get('tab') === 'resumo') return false;
      // Com o HUB ligado, as ruas chegam com a rota: perguntar antes só atrapalha.
      return !lerUrlHub() && localStorage.getItem(DAILY_CONFIRMED_DATE_KEY) !== dataLocal();
    } catch (_e) {
      return false;
    }
  });

  // Lista de ruas selecionadas para a rota de hoje
  const [savedStreets, setSavedStreets] = useState<string[]>(() => {
    const parsed = lerJSON<unknown>(STREETS_STORAGE_KEY, null);
    if (Array.isArray(parsed) && parsed.length > 0) return normalizeStreetList(parsed as string[]);
    return normalizeStreetList(DEFAULT_STREETS);
  });

  // Entregas do dia (começam vazias; nenhum dado de demonstração é injetado)
  const [deliveries, setDeliveries] = useState<DeliveryData[]>(carregarPacotes);
  /** Ao abrir, cai na primeira rua que ainda tem pacote para entregar. */
  const [activeStreet, setActiveStreet] = useState<string>(() => savedStreets.find((r) => contarPacotes(pacotesDaRua(deliveries, r)).pendentes > 0) ?? savedStreets[0]);

  useEffect(() => {
    gravarJSON(LOCAL_STORAGE_KEY, deliveries);
  }, [deliveries]);

  useEffect(() => {
    gravarJSON(STREETS_STORAGE_KEY, savedStreets);
  }, [savedStreets]);

  // ---- Ponte com o LogiScan HUB (carga → Street → eventos) ----------------------
  /** Cards que o Street já tem: a carga do HUB só ENCAIXA aqui (nada nasce sozinho). */
  const montarCatalogo = (ruas = savedStreets, apelidos = apelidosRua, regioes = cardsRegiao): CatalogoRuas => {
    const cardsHub = DAILY_STREET_CARDS.filter((c) => c.type === 'hub').map((c) => c.streetName);
    const ehRegiao = (n: string) => ehAreaManilha(n) || [...cardsHub, ...regioes].some((r) => chaveTexto(r) === chaveTexto(n));
    return {
      ruas: [...DAILY_STREET_CARDS.filter((c) => c.type === 'street').map((c) => c.streetName), ...ruas.filter((n) => !ehRegiao(n))],
      manilha: MANILHA_SUB_STREETS.map((m) => m.name),
      regioes: [...cardsHub.filter((n) => !ehAreaManilha(n)), ...regioes],
      apelidos,
    };
  };

  // A identidade vem do PERFIL escolhido (sessão), não do aparelho. Trocar de perfil é sempre explícito.
  // Memórias separadas: a memória pessoal (endereços) é do perfil; regiões e histórico oficial são do HUB.
  const { memoria, atualizar } = useMemoria();
  const [ajudanteHub, setAjudanteHub] = useState<AjudanteHub | null>(lerAjudanteDoAparelho);
  const [saidaHub, setSaidaHub] = useState<ItemSaida[]>(lerSaida);
  const [guardadosHub, setGuardadosHub] = useState<Guardados>(lerGuardados);
  const [avisoHub, setAvisoHub] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [urlHub, setUrlHub] = useState<string>(lerUrlHub);
  const [perfisHub, setPerfisHub] = useState<AjudanteHub[] | null>(null);
  const [cargaOferecida, setCargaOferecida] = useState<{ doc: DocumentoCarga; novos: number; retirados: number } | null>(null);
  // Faixa "Repasse do Hugo para João" (rota repassada na hora pelo HUB): fica até o ajudante dizer "Entendi".
  const [repasseHub, setRepasseHub] = useState<{ chave: string; texto: string } | null>(null);
  // Sem endereço do HUB (produção sem configurar) = sem transporte: o Street não faz nenhuma requisição ao HUB.
  // Sessão de CONTA (login no HUB): o token só vale para o perfil dono dele; perfil sem conta não manda credencial.
  const [sessaoConta, setSessaoConta] = useState<SessaoConta | null>(lerSessaoConta);
  const tokenRef = useRef<string | null>(sessaoConta?.token ?? null);
  const renovarRef = useRef<string | null>(sessaoConta?.renovar ?? null);
  useEffect(() => {
    gravarSessaoConta(sessaoConta);
  }, [sessaoConta]);
  const transporte = useMemo(() => (urlHub ? transporteHttp(urlHub, {
        token: () => tokenRef.current,
        renovar: () => renovarRef.current,
        aoRenovar: (token, renovar) => {
          tokenRef.current = token;
          if (renovar) renovarRef.current = renovar;
          setSessaoConta((s) => (s ? { ...s, token, renovar: renovar ?? s.renovar } : s));
        },
      }) : null), [urlHub]);
  // Conhecimento de ruas do aparelho decidido na revisão (rua/região do HUB → card existente).
  const [apelidosRua, setApelidosRua] = useState<Record<string, string>>(lerApelidosRua);
  const [cardsRegiao, setCardsRegiao] = useState<string[]>(lerCardsDeRegiao);
  useEffect(() => {
    gravarApelidosRua(apelidosRua);
  }, [apelidosRua]);
  useEffect(() => {
    gravarCardsDeRegiao(cardsRegiao);
  }, [cardsRegiao]);
  useEffect(() => {
    gravarAjudanteDoAparelho(ajudanteHub);
  }, [ajudanteHub]);
  useEffect(() => {
    gravarSaida(saidaHub);
  }, [saidaHub]);
  useEffect(() => {
    gravarGuardados(guardadosHub);
  }, [guardadosHub]);

  // Qualquer entrega ou insucesso de um pacote da carga (por qualquer tela) vira evento na fila para o HUB.
  const deliveriesAnteriores = useRef(deliveries);
  // Lista MAIS RECENTE (a que a próxima busca de carga deve usar): uma busca que termina depois de outra
  // não pode trabalhar em cima de uma lista velha e desfazer o que acabou de acontecer (entregas, pacotes recebidos).
  const deliveriesRef = useRef(deliveries);
  deliveriesRef.current = deliveries;
  useEffect(() => {
    const novos = detectarEventos(deliveriesAnteriores.current, deliveries, ajudanteHub?.id);
    deliveriesAnteriores.current = deliveries;
    if (novos.length > 0) setSaidaHub((s) => acumularSaida(s, novos));
    // As fotos seguem o desfecho: entregou, elas podem ir; não entregou, não provam nada.
    const ids = (tipo: string) => novos.filter((e) => e.tipo === tipo).map((e) => e.hub_pacote_id);
    const entregues = ids('ENTREGA_REGISTRADA');
    const naoEntregues = ids('INSUCESSO_REGISTRADO');
    if (entregues.length > 0) void filaDeFotos.liberar(entregues);
    if (naoEntregues.length > 0) void filaDeFotos.descartar(naoEntregues);
  }, [deliveries, ajudanteHub]);

  const trocarLista = (lista: DeliveryData[]) => {
    deliveriesAnteriores.current = lista; // chegar/sair da tela não é acontecimento
    deliveriesRef.current = lista;
    setDeliveries(lista);
  };

  const carregarPerfis = async () => {
    if (!transporte) {
      setPerfisHub(null);
      return;
    }
    try {
      setPerfisHub(await transporte.perfis());
    } catch (e) {
      setPerfisHub(null);
      // HUB com login obrigatório (Vercel): a lista de perfis só existe depois de entrar — não é erro, não assusta.
      if (e instanceof ErroTransporte && (e.status === 401 || e.status === 403)) return;
      setAvisoHub({ tipo: 'erro', texto: `${(e as Error).message}. Pode seguir: o que você fizer fica guardado no celular.` });
    }
  };
  useEffect(() => {
    if (!ajudanteHub) carregarPerfis();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transporte]);

  /** Abre a sessão do perfil: volta o que estava guardado com ele e troca para a MEMÓRIA PESSOAL dele. */
  const abrirSessao = (ajudante: AjudanteHub, lista: DeliveryData[]): { lista: DeliveryData[]; memoria: typeof memoria } | null => {
    let r: ReturnType<typeof iniciarSessao>;
    try {
      r = iniciarSessao(ajudante, lista, guardadosHub);
    } catch (e) {
      setAvisoHub({ tipo: 'erro', texto: (e as Error).message });
      return null;
    }
    gravarMemoriaSemPerfil(memoria); // a memória em uso até aqui é a do aparelho sem perfil
    let memoriaDoPerfil = r.memoria;
    if (!memoriaDoPerfil) {
      const temMemoria = Object.keys(memoria.destinos).length > 0;
      memoriaDoPerfil =
        temMemoria &&
        window.confirm(`Primeira vez de ${ajudante.nome} neste aparelho. Copiar a memória de endereços do aparelho para o perfil dele? (Se não, ele começa com memória vazia.)`)
          ? memoria
          : memoriaVazia();
    }
    const m = memoriaDoPerfil;
    atualizar(() => m);
    setGuardadosHub(r.guardados);
    setSaidaHub(r.saida);
    setAjudanteHub(ajudante);
    setCargaOferecida(null);
    return { lista: r.deliveries, memoria: m };
  };

  /** O HUB repassou uma rota (saindo deste perfil ou chegando nele): avisa, uma vez por repasse. */
  const avisarRepasse = (c: DocumentoCarga) => {
    const hora = (iso: string) => new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    const para = c.carga.repassada_para;
    const de = c.carga.repassada_de;
    const info = para
      ? {
          chave: `${c.carga.id}:para:${para.em}`,
          texto: `Repasse do ${c.ajudante.nome} para ${para.ajudante.nome} às ${hora(para.em)}: ${para.pacotes} pacote(s) saíram da sua rota${para.motivo ? ` (${para.motivo})` : ''}.`,
        }
      : de
        ? {
            chave: `${c.carga.id}:de:${de.em}`,
            texto: `Repasse do ${de.ajudante.nome} para ${c.ajudante.nome} às ${hora(de.em)}: você assumiu ${de.pacotes} pacote(s) da rota ${de.carga_codigo}${de.motivo ? ` (${de.motivo})` : ''}.`,
          }
        : null;
    if (!info) return;
    if (lerJSON<string[]>('logiscan_street_repasses_vistos_v0', []).includes(info.chave)) return;
    setRepasseHub((atual) => (atual?.chave === info.chave ? atual : info));
  };
  const dispensarRepasse = () => {
    if (!repasseHub) return;
    const vistos = lerJSON<string[]>('logiscan_street_repasses_vistos_v0', []);
    gravarJSON('logiscan_street_repasses_vistos_v0', [...vistos, repasseHub.chave].slice(-50));
    setRepasseHub(null);
  };

  /** Aplica uma carga (vinda do HUB ou de arquivo) ao perfil ativo. */
  const aplicarCarga = (carga: DocumentoCarga, lista: DeliveryData[], origem: 'hub' | 'arquivo', base = memoria) => {
    const agora = new Date().toISOString();
    avisarRepasse(carga);
    const r = receberCarga(base, carga, lista, agora, montarCatalogo());
    const ret = retiradosDaCarga(carga, lista);
    const trocados = new Map(r.atualizados.map((d) => [d.id_entrega, d]));
    if (r.cardsCriados.length) {
      setSavedStreets((prev) => [...prev, ...r.cardsCriados.filter((c) => !prev.some((s) => chaveTexto(s) === chaveTexto(c)))]);
    }
    atualizar(() => r.memoria);
    const listaFinal = deduplicarPacotesHub([...r.novos, ...lista.filter((d) => !ret.remover.includes(d.id_entrega)).map((d) => trocados.get(d.id_entrega) ?? d)]);
    trocarLista(listaFinal);
    // Carga NOVA: as Rotas passam a ser só o que o ajudante recebeu (não as 8 ruas de sempre).
    // Carga já conhecida (atualização): só acrescenta — o efeito das ruas dos pacotes cuida disso.
    if (!lista.some((d) => d.hub?.carga_id === carga.carga.id)) {
      const rotas = rotasDoDia(listaFinal);
      if (rotas.length > 0) {
        setSavedStreets(rotas);
        if (!rotas.some((s) => chaveTexto(s) === chaveTexto(activeStreet))) setActiveStreet(rotas[0]);
        try {
          localStorage.setItem(DAILY_CONFIRMED_DATE_KEY, dataLocal());
        } catch (_e) {}
      }
    }
    setCargaOferecida(null);
    const ruasNovas = [...new Set(r.novos.filter((d) => !d.hub?.revisar_rua).map((d) => d.rua_operacional || d.sub_rua_manilha || d.endereco_rua || ''))].filter(Boolean).map((n) => n.replace(/^Rua /, ''));
    const conta = (n: number, um: string, varios: string) => (n ? [`${n} ${n === 1 ? um : varios}`] : []);
    const partes = [
      ...(r.novos.length ? [`${conta(r.novos.length, 'pacote novo', 'pacotes novos')[0]}${ruasNovas.length ? ` em ${ruasNovas.slice(0, 3).join(', ')}${ruasNovas.length > 3 ? ` e mais ${ruasNovas.length - 3}` : ''}` : ''}`] : []),
      ...conta(ret.remover.length, 'saiu da sua rota', 'saíram da sua rota'),
      ...conta(r.destinoPendente, 'com o local para confirmar', 'com o local para confirmar'),
      ...conta(r.revisar.length, 'rua que o Street não conhece, veja em cima da lista', 'ruas que o Street não conhece, veja em cima da lista'),
    ];
    setAvisoHub({
      tipo: r.revisar.length ? 'erro' : 'ok',
      texto: `${partes.join('; ') || 'Rota atualizada'}.${carga.carga.situacao === 'MONTADA' ? ' A rota ainda não foi iniciada no HUB.' : ''}`,
    });
    if (origem === 'hub') {
      transporte?.confirmarRecebimento(carga.carga.id, carga.ajudante.id, carga.pacotes.length).catch(() => undefined);
    }
  };

  const handleEscolherPerfil = (ajudante: AjudanteHub) => {
    if (ajudanteHub) return;
    const aberta = abrirSessao(ajudante, deliveries);
    if (!aberta) return;
    trocarLista(aberta.lista);
    setAvisoHub({ tipo: 'ok', texto: `Perfil de ${ajudante.nome} ativo neste aparelho.` });
    buscarCargaHub(ajudante, aberta.lista);
  };

  /**
   * Busca no HUB a carga do PERFIL ativo e, se houver novidade (ruas repassadas/retiradas), carrega na hora
   * com aviso claro. `automatico` = chamada do sincronismo periódico: sem mensagens quando nada mudou.
   */
  const buscandoCarga = useRef(false);
  const marcaDaCarga = useRef<{ perfil: string; marca: string; pacotes: number } | null>(null);
  const buscarCargaHub = async (perfil = ajudanteHub, _lista = deliveries, automatico = false) => {
    if (!perfil || !transporte) return;
    // Uma busca por vez: login, 15 s, foco e visibilidade disparam quase juntos e se atropelavam (duas cargas "recebidas" no mesmo segundo).
    // E nunca junto com uma etiqueta a caminho: a resposta velha tiraria da tela o pacote que acabou de nascer.
    if (buscandoCarga.current || contandoAoHub.current) return;
    buscandoCarga.current = true;
    try {
      // A pergunta automática leva a marca do que já chegou. Se sumiu pacote daqui (limpou a lista), pede tudo de novo.
      const noAparelho = deliveriesRef.current.filter((d) => d.hub?.ajudante_id === perfil.id).length;
      const m = marcaDaCarga.current;
      const r = await transporte.cargasDoPerfil(perfil.id, automatico && m?.perfil === perfil.id && noAparelho >= m.pacotes ? m.marca : undefined);
      if (!r) return; // nada mudou no HUB
      const [doc] = r.cargas;
      const lembrar = () => {
        marcaDaCarga.current = r.marca ? { perfil: perfil.id, marca: r.marca, pacotes: deliveriesRef.current.filter((d) => d.hub?.ajudante_id === perfil.id).length } : null;
      };
      if (!doc) {
        lembrar();
        setCargaOferecida(null);
        if (!automatico) setAvisoHub({ tipo: 'ok', texto: `Nenhuma carga ativa para ${perfil.nome} no HUB.` });
        return;
      }
      const v = validarCarga(doc);
      if ('erros' in v) {
        setAvisoHub({ tipo: 'erro', texto: `Carga do HUB recusada: ${v.erros.slice(0, 3).join('; ')}` });
        return;
      }
      if (!cargaDoPerfil(perfil, v.carga)) {
        setAvisoHub({ tipo: 'erro', texto: `O HUB devolveu a carga de ${v.carga.ajudante.nome} para o perfil de ${perfil.nome}: recusada.` });
        return;
      }
      avisarRepasse(v.carga);
      // Uma etiqueta recusada (estava com outro) chegou agora na carga dele: vale tentar o vínculo de novo.
      const daCarga = (d: DeliveryData) => !!d.etiqueta?.recusa && v.carga.pacotes.some((p) => nasceuDaEtiqueta(p, [d]));
      if (deliveriesRef.current.some(daCarga)) setDeliveries((l) => l.map((d) => (daCarga(d) ? { ...d, etiqueta: { ...d.etiqueta!, recusa: undefined } } : d)));
      const lista = deliveriesRef.current; // a lista de AGORA, não a de quando a busca começou
      const naTela = new Set(lista.map((d) => d.hub?.pacote_id).filter(Boolean));
      const novos = v.carga.pacotes.filter((p) => !naTela.has(p.hub_pacote_id) && !nasceuDaEtiqueta(p, lista)).length;
      const retirados = retiradosDaCarga(v.carga, lista).remover.length;
      const paraEncaixar = semEncaixe(v.carga, lista);
      if (novos === 0 && retirados === 0 && paraEncaixar === 0) {
        lembrar();
        setCargaOferecida(null);
        if (!automatico) setAvisoHub({ tipo: 'ok', texto: `Carga ${v.carga.carga.codigo} já está atualizada neste aparelho.` });
        return;
      }
      // É a carga DESTE perfil: entra direto, com aviso claro (carga de outro perfil nunca chega aqui).
      aplicarCarga(v.carga, lista, 'hub');
      lembrar();
    } catch (e) {
      if (e instanceof ErroTransporte && e.status === 401 && sessaoConta) {
        handleEncerrarSessao({ expirada: true });
        return;
      }
      if (!automatico) {
        setAvisoHub({ tipo: 'erro', texto: e instanceof ErroTransporte ? `${e.message}. Pode seguir: o que você fizer fica guardado no celular.` : (e as Error).message });
      }
    } finally {
      buscandoCarga.current = false;
    }
  };

  /** Entrar com usuário + PIN. O PIN só passa por aqui: nada dele é guardado. */
  const handleEntrar = async (usuario: string, pin: string): Promise<RetornoLogin> => {
    if (!transporte) return { tipo: 'erro', texto: 'Informe o endereço do HUB primeiro.' };
    try {
      const r = await transporte.login(usuario, pin);
      if (!r.perfil.id) {
        return { tipo: 'erro', texto: 'Esta conta é só de administração e não tem perfil de ajudante para entregar. Peça para ligar um ajudante a ela no HUB.' };
      }
      const perfil: AjudanteHub = { id: r.perfil.id, nome: r.perfil.nome };
      tokenRef.current = r.token;
      renovarRef.current = r.renovar ?? null;
      const aberta = abrirSessao(perfil, deliveries);
      if (!aberta) {
        tokenRef.current = null;
        renovarRef.current = null;
        return { tipo: 'erro', texto: 'Há pacotes de outro ajudante na tela. Encerre a sessão dele antes de entrar.' };
      }
      setSessaoConta({ token: r.token, renovar: r.renovar, perfilId: perfil.id, papel: r.perfil.papel });
      trocarLista(aberta.lista);
      setAvisoHub({ tipo: 'ok', texto: `Bem-vindo, ${perfil.nome}.` });
      buscarCargaHub(perfil, aberta.lista);
      return { tipo: 'ok', texto: `Bem-vindo, ${perfil.nome}.` };
    } catch (e) {
      if (e instanceof ErroTransporte && e.status === 0) return { tipo: 'erro', texto: `${e.message}. Confira se o HUB está ligado.` };
      const c = e instanceof ErroTransporte ? classificarErroConta(e.status, e.corpo) : null;
      return { tipo: 'erro', texto: c?.mensagem ?? (e as Error).message };
    }
  };

  const handleCriarConta = async (dados: DadosNovaConta): Promise<RetornoLogin> => {
    if (!transporte) return { tipo: 'erro', texto: 'Informe o endereço do HUB primeiro.' };
    try {
      await transporte.criarConta(dados);
      return { tipo: 'ok', texto: 'Pedido enviado ao Hugo. Quando ele aprovar, entre com seu usuário e PIN.' };
    } catch (e) {
      if (e instanceof ErroTransporte && e.status === 0) return { tipo: 'erro', texto: `${e.message}. Confira se o HUB está ligado.` };
      const c = e instanceof ErroTransporte ? classificarErroConta(e.status, e.corpo) : null;
      return { tipo: 'erro', texto: c?.mensagem ?? (e as Error).message };
    }
  };

  // Sincronismo HUB → Street: com um perfil ativo, confere a carga dele a cada 15 s e ao voltar para o app.
  const buscarRef = useRef(buscarCargaHub);
  buscarRef.current = buscarCargaHub;

  /**
   * Envio AUTOMÁTICO da confirmação de entrega/insucesso ao HUB. Silencioso: se o HUB estiver fora,
   * a fila continua no aparelho e tenta de novo no próximo ciclo (idempotente pelo id do evento).
   * Só marca como enviado o que o HUB aceitou ou já tinha; recusado continua na fila e aparece no botão manual.
   */
  const enviandoAuto = useRef(false);
  const recusasAvisadas = useRef(new Set<string>());
  const enviarAutomaticoRef = useRef<() => Promise<void>>(async () => undefined);
  enviarAutomaticoRef.current = async () => {
    if (!transporte || !ajudanteHub || enviandoAuto.current) return;
    const pendentes = saidaHub.filter((e) => !e.exportado_em);
    if (pendentes.length === 0) return;
    enviandoAuto.current = true;
    try {
      const agora = new Date().toISOString();
      const doc = montarDocumentoEventos(pendentes, ajudanteHub, agora);
      const r = await transporte.enviarEventos(doc);
      const recusados = new Set(r.recusados.map((x) => x.codigo));
      // Recusa não pode ser muda: a entrega e a foto ficam aqui, e a pessoa precisa saber por quê (uma vez por motivo).
      const nova = r.recusados.find((x) => !recusasAvisadas.current.has(`${x.codigo}|${x.motivo}`));
      r.recusados.forEach((x) => recusasAvisadas.current.add(`${x.codigo}|${x.motivo}`));
      if (nova) setAvisoHub({ tipo: 'erro', texto: `O HUB não aceitou a entrega ${nova.codigo}: ${nova.motivo}. Ela e a foto continuam guardadas aqui.` });
      const ids = new Set(pendentes.filter((e) => !recusados.has(e.codigo)).map((e) => e.id_evento));
      setSaidaHub((s) => marcarExportados(s, agora, ids));
    } catch (e) {
      // HUB fora do ar: fica na fila. Token recusado: a sessão expirou → volta ao login (nada é apagado).
      if (e instanceof ErroTransporte && e.status === 401 && sessaoConta) handleEncerrarSessao({ expirada: true });
    } finally {
      enviandoAuto.current = false;
    }
  };
  /** As fotos vão por conta própria, no mesmo ritmo da entrega. Sem internet, esperam no celular. */
  const { fotos } = useFotos();
  const fotosNaFila = fotos.filter((f) => f.estado === 'na_fila').length;
  const saidaRef = useRef(saidaHub);
  saidaRef.current = saidaHub;
  const voltaram = useRef(new Set<string>());
  const motivoContado = useRef<string | null>(null);
  const enviarFotosRef = useRef<(jaEHora?: boolean) => Promise<void>>(async () => undefined);
  enviarFotosRef.current = async (jaEHora = false) => {
    if (!transporte || !ajudanteHub || navigator.onLine === false) return;
    const semEntrega = new Set<string>();
    await filaDeFotos.enviar(async (f) => {
      const r = await transporte.enviarFoto(f);
      r.esperando.forEach((id) => semEntrega.add(id));
      return r;
    }, ajudanteHub.id, { jaEHora });
    const presas = filaDeFotos.ver().fotos.filter((f) => f.aviso && (f.estado === 'recusada' || (f.estado === 'na_fila' && f.tentativas > 1)));
    const motivo = presas[0]?.aviso;
    if (motivo && motivo !== motivoContado.current) {
      motivoContado.current = motivo;
      transporte.avisarFotoPresa(ajudanteHub.id, motivo, presas.length).catch(() => (motivoContado.current = null));
    }
    const voltar = devolverAFila(saidaRef.current, [...semEntrega], voltaram.current);
    if (voltar === saidaRef.current) return;
    const ids = new Set(voltar.filter((e) => !e.exportado_em).map((e) => e.id_evento));
    saidaRef.current.forEach((e) => e.exportado_em && ids.has(e.id_evento) && voltaram.current.add(e.id_evento));
    setSaidaHub((s) => s.map((e) => (e.exportado_em && ids.has(e.id_evento) ? { ...e, exportado_em: null } : e)));
  };
  /**
   * Pacotes que nasceram da foto da etiqueta: o HUB fica sabendo por trás, e a entrega nunca espera por isso.
   * Os primeiros segundos são do "Desfazer". Recusa (está com outro ajudante, já entregue) aparece uma vez e não insiste.
   */
  const DESFAZER_MS = 6000;
  const etiquetasPendentes = deliveries.filter((d) => d.etiqueta && !d.hub && !d.etiqueta.recusa).length;
  const contandoAoHub = useRef(false);
  const contarEtiquetasRef = useRef<() => Promise<void>>(async () => undefined);
  contarEtiquetasRef.current = async () => {
    if (!transporte || !ajudanteHub || contandoAoHub.current || buscandoCarga.current || navigator.onLine === false) return;
    contandoAoHub.current = true;
    try {
      for (const d of deliveriesRef.current.filter((x) => x.etiqueta?.ajudante_id === ajudanteHub.id && !x.hub && !x.etiqueta.recusa && Date.now() - Date.parse(x.data_hora_entrada || x.data_hora) > DESFAZER_MS)) {
        const e = d.etiqueta!;
        try {
          const r = await transporte.registrarEtiqueta({
            ajudanteId: ajudanteHub.id, transportadora: e.transportadora, codigo: d.codigo_pacote,
            dados: { destinatario: ehNomeGenerico(d.nome_destinatario) ? '' : d.nome_destinatario!, rua: ruaRealDoPacote(d), numero: d.numero_casa || '', complemento: d.complemento || '', cep: e.cep || '' },
          });
          await filaDeFotos.trocarPacote(d.id_entrega, r.pacote_id); // antes do vínculo: a entrega libera as fotos pelo id do HUB
          setDeliveries((l) => l.map((x) => (x.id_entrega === d.id_entrega ? { ...x, etiqueta: undefined, hub: { pacote_id: r.pacote_id, transportadora: r.transportadora, carga_id: r.carga_id, carga_codigo: r.carga_codigo, ajudante_id: ajudanteHub.id } } : x)));
        } catch (erro) {
          const status = erro instanceof ErroTransporte ? erro.status : 0;
          if (status !== 400 && status !== 409) break; // sem internet, HUB fora ou login vencido: tenta na próxima volta
          const recusa = (erro as Error).message;
          setDeliveries((l) => l.map((x) => (x.id_entrega === d.id_entrega ? { ...x, etiqueta: { ...e, recusa } } : x)));
          setAvisoHub({ tipo: 'erro', texto: `${d.numero_casa}, ${d.nome_destinatario}: ${recusa}. Ficou só no seu celular.` });
        }
      }
    } finally {
      contandoAoHub.current = false;
    }
  };
  useEffect(() => {
    if (etiquetasPendentes === 0) return;
    const t = setTimeout(() => void contarEtiquetasRef.current(), DESFAZER_MS + 300);
    return () => clearTimeout(t);
  }, [etiquetasPendentes, ajudanteHub, transporte]);
  const mapa = useMapaDoAjudante(transporte, ajudanteHub?.id ?? null, deliveries.find((d) => d.hub?.ajudante_id === ajudanteHub?.id)?.hub?.carga_id ?? '', (texto) => setRecado({ tipo: 'erro', texto }));
  const pendentesDeEnvio = saidaHub.filter((e) => !e.exportado_em).length;
  // Foto nova na fila, ou o HUB acabou de receber a entrega que ela esperava: tenta já.
  useEffect(() => {
    if (fotosNaFila > 0) void enviarFotosRef.current(pendentesDeEnvio === 0);
  }, [fotosNaFila, pendentesDeEnvio, ajudanteHub, transporte]);
  useEffect(vigiarVersao, []);
  useEffect(() => {
    const voltou = () => void enviarFotosRef.current(true);
    window.addEventListener('online', voltou);
    return () => window.removeEventListener('online', voltou);
  }, []);
  useEffect(() => {
    if (pendentesDeEnvio > 0) enviarAutomaticoRef.current();
  }, [pendentesDeEnvio, ajudanteHub, transporte]);

  useEffect(() => {
    if (!ajudanteHub || !transporte) return;
    const tick = () => {
      buscarRef.current(undefined, undefined, true);
      enviarAutomaticoRef.current();
      void enviarFotosRef.current();
      void contarEtiquetasRef.current();
    };
    const id = window.setInterval(tick, 15000);
    const aoVoltar = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', aoVoltar);
    window.addEventListener('focus', aoVoltar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', aoVoltar);
      window.removeEventListener('focus', aoVoltar);
    };
  }, [ajudanteHub, transporte]);

  const handleCarregarArquivo = async (arquivo: File) => {
    let bruto: unknown;
    try {
      bruto = JSON.parse(await arquivo.text());
    } catch {
      setAvisoHub({ tipo: 'erro', texto: `${arquivo.name} não é um JSON válido.` });
      return;
    }
    const v = validarCarga(bruto);
    if ('erros' in v) {
      setAvisoHub({ tipo: 'erro', texto: `Carga recusada: ${v.erros.slice(0, 3).join('; ')}` });
      return;
    }
    const carga = v.carga;
    const permissao = podeCarregar(ajudanteHub, carga);
    if (permissao === 'outro_ajudante') {
      setAvisoHub({
        tipo: 'erro',
        texto: `Esta carga é de ${carga.ajudante.nome}, mas o perfil ativo é ${ajudanteHub!.nome}. Troque de perfil antes.`,
      });
      return;
    }
    if (permissao === 'sem_sessao') {
      if (!window.confirm(`Ativar o perfil de ${carga.ajudante.nome} neste aparelho para receber a carga ${carga.carga.codigo}?`)) return;
      const aberta = abrirSessao(carga.ajudante, deliveries);
      if (!aberta) return;
      aplicarCarga(carga, aberta.lista, 'arquivo', aberta.memoria);
      return;
    }
    aplicarCarga(carga, deliveries, 'arquivo');
  };

  /** `expirada` = o HUB recusou o token (401): sai sem perguntar, guardando tudo do perfil, e pede o login de novo. */
  const handleEncerrarSessao = (opcoes?: { expirada?: boolean; confirmado?: boolean }) => {
    if (!ajudanteHub) return;
    const expirada = opcoes?.expirada === true;
    const pendentes = saidaHub.filter((e) => !e.exportado_em).length;
    const aviso = pendentes
      ? `\n\n${pendentes} acontecimento(s) ainda não foram enviados ao HUB. Eles ficam guardados com ${ajudanteHub.nome} e voltam quando o perfil dele for ativado de novo.`
      : '';
    // A confirmação é feita no painel (botão "Sim, trocar"): window.confirm pode ser bloqueado pelo navegador.
    if (!expirada && opcoes?.confirmado !== true && !window.confirm(`Trocar de perfil? A carga, a fila e a memória de ${ajudanteHub.nome} ficam guardadas à parte.${aviso}`)) return;
    const r = encerrarSessao(ajudanteHub, deliveries, saidaHub, guardadosHub, memoria);
    trocarLista(r.deliveries);
    setSaidaHub(r.saida);
    setGuardadosHub(r.guardados);
    const semPerfil = lerMemoriaSemPerfil() ?? memoriaVazia();
    atualizar(() => semPerfil);
    setCargaOferecida(null);
    setAvisoHub(
      expirada
        ? { tipo: 'erro', texto: `A sessão de ${ajudanteHub.nome} expirou. Entre de novo — nada foi apagado.` }
        : { tipo: 'ok', texto: `Perfil de ${ajudanteHub.nome} encerrado neste aparelho. Nada foi apagado.` },
    );
    tokenRef.current = null;
    renovarRef.current = null;
    setSessaoConta(null);
    setAjudanteHub(null);
    carregarPerfis();
  };

  const baixarArquivoEventos = (doc: ReturnType<typeof montarDocumentoEventos>, agora: string) => {
    const nome = `retorno-street-${doc.ajudante.nome.replace(/[^\w-]+/g, '_')}-${agora.slice(0, 16).replace(/[:T]/g, '-')}.json`;
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: nome });
    a.click();
    URL.revokeObjectURL(url);
    return nome;
  };

  const handleEnviarAoHub = async (modo: 'hub' | 'arquivo' = 'hub') => {
    if (!ajudanteHub || saidaHub.length === 0) return;
    const agora = new Date().toISOString();
    const doc = montarDocumentoEventos(saidaHub, ajudanteHub, agora);
    if (modo === 'hub' && transporte) {
      try {
        const r = await transporte.enviarEventos(doc);
        // Recusado continua na fila: marcar como enviado fazia a entrega (e a foto dela) sumir do caminho para sempre.
        const recusados = new Set(r.recusados.map((x) => x.codigo));
        setSaidaHub((s) => marcarExportados(s, agora, new Set(doc.eventos.filter((e) => !recusados.has(e.codigo)).map((e) => e.id_evento))));
        setAvisoHub({
          tipo: r.recusados.length ? 'erro' : 'ok',
          texto:
            `HUB: ${r.aceitos} registrado(s), ${r.repetidos} já recebido(s)` +
            (r.recusados.length ? `, ${r.recusados.length} recusado(s): ${r.recusados.map((x) => `${x.codigo} — ${x.motivo}`).join('; ')}` : '.'),
        });
        return;
      } catch (e) {
        setAvisoHub({ tipo: 'erro', texto: `${(e as Error).message}. Ficou guardado no celular e vai sozinho.` });
        return; // só o arquivo que a pessoa pediu tira da fila
      }
    }
    const nome = baixarArquivoEventos(doc, agora);
    setSaidaHub((s) => marcarExportados(s, agora, new Set(doc.eventos.map((e) => e.id_evento))));
    setAvisoHub({ tipo: 'ok', texto: `${nome} gerado com ${doc.eventos.length} acontecimento(s). Leve este arquivo ao HUB.` });
  };

  const handleUrlHub = (url: string) => {
    gravarUrlHub(url);
    setUrlHub(lerUrlHub());
  };

  // Ruas dos pacotes carregados entram na lista da região (sem duplicar e sem soltar sub-ruas da Manilha)
  useEffect(() => {
    setSavedStreets((prev) => {
      const map = new Map<string, string>();
      prev.forEach((st) => {
        const clean = st?.trim();
        if (clean && !/^rua\s+[a-k]$/i.test(clean)) map.set(chaveTexto(clean), clean);
      });
      let changed = false;
      rotasDoDia(deliveries).forEach((st) => {
        if (!/^rua\s+[a-k]$/i.test(st) && !map.has(chaveTexto(st))) {
          map.set(chaveTexto(st), st);
          changed = true;
        }
      });
      return changed ? Array.from(map.values()) : prev;
    });
  }, [deliveries]);

  // Revisão de ruas não reconhecidas (carga do HUB): encaixar num card existente ou criar o card — sempre por decisão.
  const decidirRevisao = (apelidos: Record<string, string>, ruas = savedStreets, regioes = cardsRegiao) => {
    setApelidosRua(apelidos);
    setDeliveries((prev) => reencaixar(prev, montarCatalogo(ruas, apelidos, regioes)));
  };
  const handleEncaixarRua = (chave: string, card: string) => decidirRevisao({ ...apelidosRua, [chave]: card });
  const handleCriarCardRua = (chave: string, nome: string) => {
    const ruas = savedStreets.some((s) => chaveTexto(s) === chaveTexto(nome)) ? savedStreets : [...savedStreets, nome];
    setSavedStreets(ruas);
    decidirRevisao({ ...apelidosRua, [chave]: nome }, ruas);
  };
  const handleCriarCardRegiao = (regiao: string) => {
    const regioes = cardsRegiao.some((r) => chaveTexto(r) === chaveTexto(regiao)) ? cardsRegiao : [...cardsRegiao, regiao];
    const ruas = savedStreets.some((s) => chaveTexto(s) === chaveTexto(regiao)) ? savedStreets : [...savedStreets, regiao];
    setCardsRegiao(regioes);
    setSavedStreets(ruas);
    decidirRevisao({ ...apelidosRua, [chaveRegiao(regiao)]: regiao }, ruas, regioes);
  };
  const revisaoRuas = useMemo(() => ruasEmRevisao(deliveries), [deliveries]);
  const cardsParaEncaixe = useMemo(() => {
    const c = montarCatalogo();
    return [...new Set([...c.ruas, ...c.regioes, 'Manilha'])].sort((a, b) => a.localeCompare(b, 'pt-BR'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedStreets, cardsRegiao, apelidosRua]);

  // Handlers de Entregas
  const handleAddBatchDeliveries = (novos: DeliveryData[]) => setDeliveries((prev) => [...novos, ...prev]);

  const handleUpdateDelivery = (updated: DeliveryData) =>
    // O vínculo com o HUB pode ter chegado enquanto a pessoa mexia: a cópia dela nunca o desfaz.
    setDeliveries((prev) => prev.map((d) => (d.id_entrega !== updated.id_entrega ? d : d.hub && !updated.hub ? { ...updated, hub: d.hub, etiqueta: undefined } : updated)));

  const handleDeleteDelivery = (id: string) => {
    void filaDeFotos.descartar([id]); // foto de etiqueta de pacote desfeito não prova nada
    setDeliveries((prev) => prev.filter((d) => d.id_entrega !== id));
  };

  // Moedas de Ouro do Dia: cada pacote entregue soma 2 moedas
  const coinsToday = useMemo(() => deliveries.filter(statusEntregue).length * 2, [deliveries]);

  const handleConfirmDailyStreets = (selected: string[]) => {
    if (selected.length > 0) {
      setSavedStreets(selected);
      if (!selected.some((s) => chaveTexto(s) === chaveTexto(activeStreet))) setActiveStreet(selected[0]);
    }
    try {
      localStorage.setItem(DAILY_CONFIRMED_DATE_KEY, dataLocal());
    } catch (_e) {}
  };

  // O que o HUB diz passa numa faixa e some (o erro demora mais, mas também sai da frente da lista).
  useEffect(() => {
    if (avisoHub) setRecado(avisoHub);
  }, [avisoHub]);
  useEffect(() => {
    if (!recado) return;
    const t = setTimeout(() => setRecado(null), recado.tipo === 'erro' ? 9000 : 4500);
    return () => clearTimeout(t);
  }, [recado]);

  const hub: PropsDoHub = {
    deliveries,
    ajudante: ajudanteHub,
    saida: saidaHub,
    aviso: avisoHub,
    perfis: perfisHub,
    guardados: Object.values(guardadosHub).map((g) => g.ajudante),
    urlHub,
    cargaOferecida,
    onEscolherPerfil: handleEscolherPerfil,
    onEntrar: handleEntrar,
    onCriarConta: handleCriarConta,
    papel: sessaoConta && ajudanteHub?.id === sessaoConta.perfilId ? sessaoConta.papel : null,
    onBuscarCarga: () => void buscarCargaHub(),
    onAceitarCarga: () => cargaOferecida && ajudanteHub && aplicarCarga(cargaOferecida.doc, deliveries, 'hub'),
    onCarregarArquivo: handleCarregarArquivo,
    onEnviarAoHub: handleEnviarAoHub,
    onEncerrarSessao: handleEncerrarSessao,
    onRecarregarPerfis: carregarPerfis,
    onMudarUrlHub: handleUrlHub,
    repasse: repasseHub,
    onDispensarRepasse: dispensarRepasse,
    revisaoRuas,
    cardsParaEncaixe,
    onEncaixarRua: handleEncaixarRua,
    onCriarCardRua: handleCriarCardRua,
    onCriarCardRegiao: handleCriarCardRegiao,
    moedas: coinsToday,
  };

  return (
    <div className="dark min-h-screen font-sans flex flex-col antialiased bg-slate-950 text-slate-100 selection:bg-lime-500 selection:text-slate-950">
      <AvisoArmazenamento />

      {activeTab === 'ruas' && <Topo pacotes={deliveries} rua={activeStreet} ruas={savedStreets} onRua={setActiveStreet} onTrocarRuas={() => setIsDailyStreetPickerOpen(true)} />}

      <main className={`flex-1 max-w-xl mx-auto w-full px-3 sm:px-4 ${activeTab === 'ruas' ? 'pt-3' : 'pt-4 pb-28'}`}>
        {!ajudanteHub && activeTab === 'ruas' && (deliveries.length === 0 ? <EntrarNoHub {...hub} /> : <button type="button" className="rt-aviso rt-largo" onClick={() => setVoceAberto(true)}><b>Você não entrou no HUB</b><span>Entrar</span></button>)}
        <AvisosDoHub {...hub} />
        {activeTab === 'ruas' && (
          <Rota
            pacotes={deliveries}
            rua={activeStreet}
            ruas={savedStreets}
            onRua={setActiveStreet}
            onAdicionar={handleAddBatchDeliveries}
            onMudar={handleUpdateDelivery}
            onExcluir={handleDeleteDelivery}
            onAvisar={(texto) => setRecado({ tipo: 'ok', texto })}
            onFecharDia={() => setIsCloseDayModalOpen(true)}
            hub={transporte && ajudanteHub ? { ajudanteId: ajudanteHub.id, consultar: (transportadora, codigo) => transporte.consultarEtiqueta({ ajudanteId: ajudanteHub.id, transportadora, codigo }).catch(() => null) } : null}
            guardando={guardando}
            onGuardando={setGuardando}
            mapa={mapa}
          />
        )}

        {activeTab === 'resumo' && (
          <Resumo
            pacotes={deliveries}
            ruas={savedStreets}
            onRua={(rua) => {
              setActiveStreet(rua);
              setActiveTab('ruas');
              window.scrollTo(0, 0);
            }}
            onMudar={handleUpdateDelivery}
            onFecharDia={() => setIsCloseDayModalOpen(true)}
            onAvisar={(texto) => setRecado({ tipo: 'ok', texto })}
          />
        )}
        {activeTab === 'associacao' && <Associacao onAvisar={(texto) => setRecado({ tipo: 'ok', texto })} />}
      </main>

      <Barra aba={activeTab} onAba={(a) => { setActiveTab(a); window.scrollTo(0, 0); }} onGuardar={() => { setActiveTab('ruas'); setGuardando(true); }} onPerfil={() => setVoceAberto(true)} atencao={!ajudanteHub || saidaHub.some((e) => !e.exportado_em)} />
      {voceAberto && <PainelHub {...hub} onFechar={() => setVoceAberto(false)} />}
      {recado && (
        <div className={`rt-toast ${recado.tipo === 'erro' ? 'erro' : ''}`} role="status">
          <span>{recado.texto}</span>
          <button type="button" onClick={() => setRecado(null)}>Fechar</button>
        </div>
      )}
      <AvisoDasFotos entregas={deliveries} />
      <Carimbo />

      {isCloseDayModalOpen && (
        <FecharDia
          pacotes={deliveries}
          aCaminho={etiquetasPendentes}
          onFechar={() => setIsCloseDayModalOpen(false)}
          onFechado={(r) => {
            setDeliveries(r.amanha);
            setIsCloseDayModalOpen(false);
            setActiveTab('resumo');
            setRecado({ tipo: 'ok', texto: `Dia fechado: ${r.entregues} no histórico${r.sobraram ? `, ${r.sobraram} para amanhã` : ''}.` });
          }}
        />
      )}
      {isDailyStreetPickerOpen && (
        <RuasDoDia
          ruas={savedStreets}
          pacotes={deliveries}
          deCaixa={cardsDeCaixa(deliveries)}
          onFechar={() => setIsDailyStreetPickerOpen(false)}
          onPronto={(ruas) => {
            handleConfirmDailyStreets(ruas);
            setIsDailyStreetPickerOpen(false);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <MemoriaProvider>
      <Conteudo />
    </MemoriaProvider>
  );
}
