/** Porta de entrada do leitor: pede ao ajudante de fundo (worker) e devolve promessas. A câmera nunca trava esperando. */
import type { CodigoLido, LinhaLida } from './interpretar';
import type { Pedido, Resposta } from './leitor.worker';

export interface Leitor {
  aquecer(): Promise<void>;
  codigos(foto: Blob): Promise<{ codigos: CodigoLido[]; giro: number }>;
  texto(foto: Blob, giro: number): Promise<LinhaLida[]>;
}

let unico: Leitor | null = null;
export const leitor = (): Leitor => (unico ??= criar());

function criar(): Leitor {
  let w: Worker | null = null;
  let n = 0;
  const esperando = new Map<number, { ok: (r: Extract<Resposta, { ok: true }>) => void; falha: (e: Error) => void }>();
  const ligar = () => {
    if (w) return w;
    w = new Worker(new URL('./leitor.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (ev: MessageEvent<Resposta>) => {
      const e = esperando.get(ev.data.id);
      esperando.delete(ev.data.id);
      if (ev.data.ok === true) e?.ok(ev.data);
      else e?.falha(new Error(ev.data.erro));
    };
    w.onerror = () => {
      // Faltou memória, por exemplo: quem esperava é avisado e o próximo pedido liga outro.
      w?.terminate();
      w = null;
      for (const e of esperando.values()) e.falha(new Error('o leitor parou'));
      esperando.clear();
    };
    return w;
  };
  type SemId<T> = T extends unknown ? Omit<T, 'id'> : never;
  const pedir = (p: SemId<Pedido>) =>
    new Promise<Extract<Resposta, { ok: true }>>((ok, falha) => {
      const id = ++n;
      esperando.set(id, { ok, falha });
      ligar().postMessage({ ...p, id });
    });
  return {
    aquecer: async () => void (await pedir({ tipo: 'aquecer' })),
    codigos: async (foto) => {
      const r = await pedir({ tipo: 'codigo', foto });
      return { codigos: r.codigos ?? [], giro: r.giro ?? 0 };
    },
    texto: async (foto, giro) => (await pedir({ tipo: 'texto', foto, giro })).linhas ?? [],
  };
}
