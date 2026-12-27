/**
 * TRANSPORTE Street ↔ HUB — separado do domínio.
 *
 * Leva e traz os MESMOS documentos do arquivo (logiscan.carga/v0 e logiscan.street-eventos/v0).
 * Hoje: HTTP local para o HUB (/api/street/*). O arquivo continua como fallback e diagnóstico.
 * Trocar o transporte depois (fila, nuvem) não muda o domínio nem os contratos.
 */
import type { AjudanteHub, DocumentoCarga, DocumentoEventos } from '../domain/cargaHub';
import type { AcaoDoMapa, MapaDoHub } from '../domain/mapaDaCaixa';
import { corpoNovaConta, type DadosNovaConta, type PapelConta } from '../domain/conta';
import { bytesDaFoto } from '../fotos/bytes';
import type { RespostaDaFoto, TipoFoto } from '../fotos/tipos';
import { lerJSON, gravarJSON } from './persistencia';

export interface RespostaLogin {
  token: string;
  /** Refresh token: troca por um token novo quando o JWT (~1h) expira. */
  renovar?: string;
  /** `id` = ajudante ligado à conta (null = conta só de administração, sem rota para entregar). */
  perfil: { id: string | null; nome: string; papel: PapelConta };
}

export interface CodigoDaEtiqueta {
  ajudanteId: string;
  transportadora: string;
  codigo: string;
}

export interface TransporteHub {
  /** Conta nova: vai para o HUB como PENDENTE até o Hugo aprovar. */
  criarConta(dados: DadosNovaConta): Promise<{ situacao: string }>;
  /** Entrar com usuário + PIN. Recusas chegam como ErroTransporte com status/codigo. */
  login(usuario: string, pin: string): Promise<RespostaLogin>;
  /** Troca o refresh token por um token novo (POST /renovar). */
  renovar(renovar: string): Promise<{ token: string; renovar?: string }>;
  /** Perfis que podem usar o Street ("Quem está usando este aparelho?"). */
  perfis(): Promise<AjudanteHub[]>;
  /**
   * Carga ativa do perfil (vazio = nenhuma). O HUB só devolve carga DESTE perfil. `tenho` = a marca da última que chegou: se
   * nada mudou, a resposta é `null` e não gasta a internet do ajudante (a pergunta é feita a cada 15 s, o dia todo).
   */
  cargasDoPerfil(ajudanteId: string, tenho?: string): Promise<{ cargas: DocumentoCarga[]; marca: string | null } | null>;
  confirmarRecebimento(cargaId: string, ajudanteId: string, quantidade: number): Promise<void>;
  /** Foto da entrega: vai a imagem em si (sem base64), com os pacotes e os papéis dela no endereço. */
  enviarFoto(f: { ajudanteId: string; pacotes: string[]; tipos: TipoFoto[]; arquivo: Blob; tiradaEm: string }): Promise<RespostaDaFoto>;
  /** Conta ao HUB por que as fotos não estão indo, para o defeito não ficar escondido no celular. */
  avisarFotoPresa(ajudanteId: string, motivo: string, quantas: number): Promise<void>;
  enviarEventos(doc: DocumentoEventos): Promise<{ aceitos: number; repetidos: number; recusados: { codigo: string; motivo: string }[] }>;
  /** Mapa das regiões que estão com o ajudante. */
  mapa(ajudanteId: string): Promise<MapaDoHub>;
  /** O que ele marcou andando. Repetir não duplica. */
  marcarNoMapa(e: { ajudanteId: string; regiaoId: string; acoes: AcaoDoMapa[] }): Promise<{ mapa: MapaDoHub; recusadas: string[] }>;
  /** O HUB já conhece este código? */
  consultarEtiqueta(e: CodigoDaEtiqueta): Promise<{ conhecido: boolean; dados: { destinatario: string; rua: string; numero: string; complemento: string } | null; impedimento: string | null }>;
  /** Põe o pacote da etiqueta na rota do ajudante. Repetir não duplica. */
  registrarEtiqueta(e: CodigoDaEtiqueta & { dados: Record<string, string> }): Promise<{ pacote_id: string; transportadora: string; codigo: string; carga_id: string; carga_codigo: string }>;
}

const CHAVE_URL = 'logiscan_street_hub_url_v0';
export const URL_PADRAO_HUB = 'http://localhost:4100';

/**
 * Endereço do HUB. Só existe se o Hugo informou (ou, em desenvolvimento local, o padrão localhost:4100).
 * Em produção (Vercel) sem endereço salvo = '' = o Street NÃO fala com o HUB, nem tenta.
 */
export function urlDoHub(salva: string | null | undefined, hostname: string): string {
  const s = (salva ?? '').trim().replace(/\/+$/, '');
  if (s) return s;
  // Produção: o HUB (https) vem da variável de ambiente VITE_HUB_URL na Vercel; sem ela, nada é chamado.
  const doAmbiente = (import.meta.env?.VITE_HUB_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (doAmbiente) return doAmbiente;
  return /^(localhost|127\.0\.0\.1)$/.test(hostname) ? URL_PADRAO_HUB : '';
}
export const lerUrlHub = () =>
  urlDoHub(lerJSON<string>(CHAVE_URL, ''), typeof window === 'undefined' ? '' : window.location.hostname);
export const gravarUrlHub = (url: string) => gravarJSON(CHAVE_URL, url.trim().replace(/\/+$/, ''));

export class ErroTransporte extends Error {
  constructor(mensagem: string, readonly status = 0, readonly corpo: { codigo?: string; mensagem?: string; ate?: string } | null = null) {
    super(mensagem);
  }
}

/** Credenciais da sessão de conta; `aoRenovar` é chamado quando o HUB deu um token novo. */
export interface CredenciaisConta {
  token: () => string | null;
  renovar: () => string | null;
  aoRenovar: (token: string, renovar?: string) => void;
}

/** `cred.token()` devolve o token da sessão de conta (null = nenhuma credencial é enviada). */
export function transporteHttp(baseUrl: string, cred: CredenciaisConta = { token: () => null, renovar: () => null, aoRenovar: () => undefined }): TransporteHub {
  /**
   * UMA renovação por vez. O código de renovar vale uma vez só: se a foto e a entrega renovassem juntas, a segunda usaria
   * um código já gasto e o ajudante seria deslogado no meio da rua. Quem chega depois espera a mesma renovação.
   */
  let renovando: Promise<void> | null = null;
  const renovarUmaVez = (codigo: string): Promise<void> =>
    (renovando ??= chamar<{ token: string; renovar?: string }>('/renovar', { renovar: codigo }, true)
      .then((novo) => cred.aoRenovar(novo.token, novo.renovar))
      .finally(() => {
        renovando = null;
      }));

  const chamar = async <T>(caminho: string, corpo?: unknown, jaRenovou = false, ler?: (r: Response, dados: unknown) => T): Promise<T> => {
    let res: Response;
    const token = cred.token();
    try {
      const headers: Record<string, string> = {};
      const imagem = corpo instanceof ArrayBuffer;
      if (corpo !== undefined) headers['Content-Type'] = imagem ? 'image/jpeg' : 'application/json';
      if (token) headers.Authorization = `Bearer ${token}`;
      res = await fetch(`${baseUrl}/api/street${caminho}`, {
        method: corpo === undefined ? 'GET' : 'POST',
        headers: Object.keys(headers).length ? headers : undefined,
        body: corpo === undefined ? undefined : imagem ? corpo : JSON.stringify(corpo),
        // Pedido que nunca responde prenderia a fila inteira: desiste e tenta na próxima volta.
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(imagem ? 60_000 : 30_000) : undefined,
      });
    } catch {
      throw new ErroTransporte('Sem contato com o HUB agora');
    }
    const dados = await res.json().catch(() => ({}));
    // Token vencido (JWT dura ~1h): renova uma vez com o refresh token e repete o pedido.
    const renovar = cred.renovar();
    if (res.status === 401 && !jaRenovou && token && renovar && caminho !== '/renovar' && caminho !== '/login') {
      try {
        // Outra chamada já renovou enquanto esta ia e voltava? Então é só repetir com o token novo.
        if (cred.token() === token) await renovarUmaVez(renovar);
        return await chamar<T>(caminho, corpo, true, ler);
      } catch {
        // renovar falhou: segue com o 401 original (o Street volta ao login)
      }
    }
    if (!res.ok) throw new ErroTransporte(dados.mensagem ?? (dados.erros ? dados.erros.join('; ') : `HUB respondeu ${res.status}`), res.status, dados);
    return ler ? ler(res, dados) : (dados as T);
  };
  return {
    criarConta: (dados) => chamar('/contas', corpoNovaConta(dados)),
    login: (usuario, pin) => chamar('/login', { usuario, pin }),
    renovar: (renovar) => chamar('/renovar', { renovar }),
    perfis: () => chamar('/perfis'),
    cargasDoPerfil: (id, tenho) =>
      chamar(`/perfis/${encodeURIComponent(id)}/cargas${tenho ? `?tenho=${encodeURIComponent(tenho)}` : ''}`, undefined, false, (r, dados) =>
        r.status === 204 ? null : { cargas: dados as DocumentoCarga[], marca: r.headers?.get('X-Marca') ?? null },
      ),
    confirmarRecebimento: async (cargaId, ajudanteId, quantidade) => {
      await chamar(`/cargas/${encodeURIComponent(cargaId)}/recebida`, { ajudanteId, quantidade });
    },
    enviarFoto: async (f) => {
      const bytes = await bytesDaFoto(f.arquivo);
      const q = new URLSearchParams({ ajudante: f.ajudanteId, pacotes: f.pacotes.join(','), tipos: f.tipos.join(','), tirada_em: f.tiradaEm });
      return chamar(`/fotos?${q}`, bytes);
    },
    avisarFotoPresa: async (ajudanteId, motivo, quantas) => void (await chamar('/fotos/presa', { ajudanteId, motivo: `${motivo} · ${navigator.userAgent}`.slice(0, 400), quantas })),
    enviarEventos: (doc) => chamar('/eventos', doc),
    mapa: (id) => chamar(`/perfis/${encodeURIComponent(id)}/mapa`),
    marcarNoMapa: (e) => chamar('/mapa', e),
    consultarEtiqueta: (e) => chamar('/etiquetas/consulta', e),
    registrarEtiqueta: (e) => chamar('/etiquetas', e),
  };
}
