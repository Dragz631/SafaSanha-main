/**
 * FILA DE FOTOS do celular. A foto é gravada no instante do clique e só sai daqui quando o HUB confirma que recebeu:
 * fechar a aba, ficar sem internet ou acabar a bateria não perde nada. Mora no IndexedDB (o localStorage não aguenta foto).
 */
import { useSyncExternalStore } from 'react';
import { bytesDaFoto } from './bytes';
import { type FotoGuardada, type RespostaDaFoto, type TipoFoto, depoisDaFalha, depoisDaResposta, idSoDoCelular } from './tipos';

export interface Gaveta {
  todas(): Promise<FotoGuardada[]>;
  guardar(f: FotoGuardada): Promise<void>;
  apagar(id: string): Promise<void>;
}

type NaGaveta = FotoGuardada & { bytes?: ArrayBuffer; mime?: string };

/** Quanto tempo o registro de uma foto enviada fica (sem o arquivo), para o pacote mostrar "foto enviada". */
const GUARDAR_REGISTRO_MS = 4 * 24 * 3600_000;

export function gavetaDoCelular(nome = 'logiscan-fotos'): Gaveta {
  let aberto: Promise<IDBDatabase> | null = null;
  const abrir = () =>
    (aberto ??= new Promise<IDBDatabase>((ok, falha) => {
      const p = indexedDB.open(nome, 1);
      p.onupgradeneeded = () => p.result.createObjectStore('fotos', { keyPath: 'id' });
      p.onsuccess = () => {
        p.result.onclose = () => (aberto = null);
        ok(p.result);
      };
      p.onerror = () => {
        aberto = null;
        falha(p.error ?? new Error('o celular não deixou guardar a foto'));
      };
    }));
  const fazer = async <T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await abrir();
    return new Promise<T>((ok, falha) => {
      const t = db.transaction('fotos', modo, { durability: 'strict' } as IDBTransactionOptions);
      const r = f(t.objectStore('fotos'));
      t.oncomplete = () => ok(r.result);
      t.onerror = t.onabort = () => falha(t.error ?? new Error('o celular não deixou guardar a foto'));
    });
  };
  return {
    todas: async () => (await fazer('readonly', (s) => s.getAll() as IDBRequest<NaGaveta[]>)).map(({ bytes, mime, ...f }) => (bytes ? { ...f, arquivo: new Blob([bytes], { type: mime }) } : f)),
    guardar: async (f) => {
      // Bytes, e não Blob: no iPhone o Blob relido depois de reabrir o app não sobe (ver bytes.ts).
      const bytes = f.arquivo ? await bytesDaFoto(f.arquivo).catch(() => null) : null;
      const linha: NaGaveta = bytes ? { ...f, arquivo: null, bytes, mime: f.arquivo!.type || 'image/jpeg' } : f;
      await fazer('readwrite', (s) => s.put(linha));
    },
    apagar: async (id) => void (await fazer('readwrite', (s) => s.delete(id))),
  };
}

export type EnviarFoto = (f: { ajudanteId: string; pacotes: string[]; tipos: TipoFoto[]; arquivo: Blob; tiradaEm: string }) => Promise<RespostaDaFoto>;

export function criarFila(gaveta: Gaveta, agora: () => number = Date.now) {
  let fotos: FotoGuardada[] = [];
  let enviando: string | null = null;
  let rodando = false;
  let vista = { fotos, enviando: null as string | null };
  const ouvintes = new Set<() => void>();
  const avisar = () => {
    vista = { fotos, enviando };
    ouvintes.forEach((o) => o());
  };
  const trocar = async (f: FotoGuardada) => {
    await gaveta.guardar(f); // grava ANTES de mostrar: o que a tela diz que está guardado, está
    fotos = fotos.some((x) => x.id === f.id) ? fotos.map((x) => (x.id === f.id ? f : x)) : [...fotos, f];
    avisar();
  };
  const tirar = async (id: string) => {
    await gaveta.apagar(id);
    fotos = fotos.filter((f) => f.id !== id);
    avisar();
  };

  const pronta = gaveta
    .todas()
    .then(async (lidas) => {
      const velhas = lidas.filter((f) => f.estado === 'enviada' && agora() - Date.parse(f.tiradaEm) > GUARDAR_REGISTRO_MS);
      fotos = lidas.filter((f) => !velhas.includes(f)).sort((a, b) => a.tiradaEm.localeCompare(b.tiradaEm));
      avisar();
      for (const v of velhas) await gaveta.apagar(v.id);
    })
    .catch(() => undefined);

  /** id do celular → id do HUB: a foto tirada bem na hora da troca também acha o dono. */
  const idNovo = new Map<string, string>();
  const fila = {
    pronta,
    assinar: (o: () => void) => (ouvintes.add(o), () => void ouvintes.delete(o)),
    ver: () => vista,

    /** Guarda a foto no celular. `concluida` = a entrega já foi registrada: pode ir para a fila direto. */
    async guardar(f: { ajudanteId: string; pacotes: string[]; tipos: TipoFoto[]; arquivo: Blob; concluida: boolean }): Promise<FotoGuardada> {
      await pronta;
      const t = agora();
      const pacotes = f.pacotes.map((p) => idNovo.get(p) ?? p);
      const nova: FotoGuardada = {
        id: `${t}-${Math.random().toString(36).slice(2, 10)}`,
        ajudanteId: f.ajudanteId, pacotes, deQuem: pacotes, tipos: f.tipos, arquivo: f.arquivo,
        tiradaEm: new Date(t).toISOString(), estado: f.concluida ? 'na_fila' : 'rascunho', tentativas: 0, proximaEm: 0, aviso: null,
      };
      await trocar(nova);
      return nova;
    },
    apagar: tirar,

    /** A entrega destes pacotes foi concluída: as fotos deles entram na fila (e só valem para os que foram entregues mesmo). */
    async liberar(entregues: string[]) {
      await pronta;
      const sim = new Set(entregues);
      for (const f of fotos.filter((x) => x.estado === 'rascunho' && x.deQuem.some((p) => sim.has(p)))) {
        const meus = f.deQuem.filter((p) => sim.has(p));
        await trocar({ ...f, deQuem: meus, pacotes: meus, estado: 'na_fila', proximaEm: 0 });
      }
    },
    /** O HUB deu o id dele ao pacote da etiqueta: as fotos passam a ser desse id. */
    async trocarPacote(de: string, para: string) {
      await pronta;
      idNovo.set(de, para);
      const t = (l: string[]) => l.map((p) => (p === de ? para : p));
      for (const f of fotos.filter((x) => x.deQuem.includes(de))) await trocar({ ...f, deQuem: t(f.deQuem), pacotes: t(f.pacotes) });
    },
    /** A entrega virou insucesso ou voltou para pendente: a foto que ainda não foi não prova mais nada. */
    async descartar(pacotes: string[]) {
      await pronta;
      const fora = new Set(pacotes);
      for (const f of fotos.filter((x) => x.estado !== 'enviada' && x.deQuem.every((p) => fora.has(p)))) await tirar(f.id);
    },

    /** Manda o que está na hora, uma por vez. Pode ser chamado à vontade: nunca roda duas vezes ao mesmo tempo. */
    async enviar(mandar: EnviarFoto, ajudanteId: string, op: { jaEHora?: boolean } = {}): Promise<number> {
      await pronta;
      if (rodando) return 0;
      rodando = true;
      let foram = 0;
      try {
        for (;;) {
          const f = fotos.find((x) => x.estado === 'na_fila' && x.ajudanteId === ajudanteId && x.arquivo && !x.pacotes.some(idSoDoCelular) && (op.jaEHora || x.proximaEm <= agora()));
          if (!f?.arquivo) break;
          enviando = f.id;
          avisar();
          try {
            const r = await mandar({ ajudanteId, pacotes: f.pacotes, tipos: f.tipos, arquivo: f.arquivo, tiradaEm: f.tiradaEm });
            await trocar(depoisDaResposta(f, r, agora()));
            foram++;
          } catch (e) {
            const erro = e as Error & { status?: number };
            await trocar(depoisDaFalha(f, { status: erro.status ?? 0, mensagem: erro.message }, agora()));
            if (!erro.status || erro.status === 401 || erro.status >= 500) break; // o caminho todo está ruim: não insiste nas outras
          }
          op = {}; // o "já" vale para a primeira volta; depois cada foto respeita a sua hora
        }
      } finally {
        rodando = false;
        enviando = null;
        avisar();
      }
      return foram;
    },
  };
  return fila;
}

export type FilaDeFotos = ReturnType<typeof criarFila>;

const semGaveta: Gaveta = { todas: async () => [], guardar: async () => { throw new Error('este navegador não guarda fotos'); }, apagar: async () => undefined };
export const filaDeFotos = criarFila(typeof indexedDB === 'undefined' ? semGaveta : gavetaDoCelular());
export const useFotos = () => useSyncExternalStore(filaDeFotos.assinar, filaDeFotos.ver);
