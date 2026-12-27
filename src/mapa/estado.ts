/** O mapa no aparelho: guarda o último que chegou, a fila do que foi marcado sem internet e a rua por onde começar hoje. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { dataLocal } from '../domain/data';
import { type AcaoDoMapa, type AcaoNaFila, type BaseDoMapa, type MapaDoHub, chaveDaAcao, comFila, montarMapa } from '../domain/mapaDaCaixa';
import { gravarJSON, lerJSON } from '../utils/persistencia';
import { ErroTransporte, type TransporteHub } from '../utils/transporteHub';

interface Guardado { mapa: MapaDoHub | null; fila: AcaoNaFila[] }
const chave = (id: string) => `logiscan_street_mapa_v0:${id}`;
const COMECO = 'logiscan_street_comeco_v0';

export function useMapaDoAjudante(transporte: TransporteHub | null, ajudanteId: string | null, carga: string, onAvisar: (t: string) => void) {
  const [g, setG] = useState<Guardado & { dono: string | null }>({ mapa: null, fila: [], dono: null });
  const [base, setBase] = useState<BaseDoMapa | null>(null);
  const [semInternet, setSemInternet] = useState(false);
  const [comeco, setComeco] = useState(() => lerJSON<{ dia: string; por: Record<string, string> }>(COMECO, { dia: '', por: {} }));
  const agora = useRef(g);
  agora.current = g;
  const ocupado = useRef(false);

  useEffect(() => {
    setG(ajudanteId ? { ...lerJSON<Guardado>(chave(ajudanteId), { mapa: null, fila: [] }), dono: ajudanteId } : { mapa: null, fila: [], dono: null });
  }, [ajudanteId]);
  useEffect(() => {
    if (g.dono) gravarJSON(chave(g.dono), { mapa: g.mapa, fila: g.fila });
  }, [g]);

  const sincronizar = useCallback(async () => {
    const dono = agora.current.dono;
    if (!transporte || !dono || dono !== ajudanteId || ocupado.current) return;
    ocupado.current = true;
    try {
      while (agora.current.fila.length) {
        const [{ regiaoId }] = agora.current.fila;
        // Um lote por região, na ordem em que foram feitas.
        const lote: AcaoNaFila[] = [];
        for (const x of agora.current.fila) { if (x.regiaoId !== regiaoId || lote.length === 100) break; lote.push(x); }
        let r: { mapa: MapaDoHub | null; recusadas: string[] };
        try {
          r = await transporte.marcarNoMapa({ ajudanteId: dono, regiaoId, acoes: lote.map((x) => x.acao) });
        } catch (e) {
          // 400/403 não melhora tentando de novo: conta e segue, senão prende tudo que vem depois.
          if (!(e instanceof ErroTransporte) || ![400, 403, 404].includes(e.status)) throw e;
          r = { mapa: null, recusadas: [e.message] };
        }
        const novo = { ...agora.current, mapa: r.mapa ?? agora.current.mapa, fila: agora.current.fila.filter((x) => !lote.includes(x)) };
        if (novo.dono !== dono) return;
        agora.current = novo;
        setG(novo);
        if (r.recusadas.length) onAvisar(`O HUB não aceitou: ${r.recusadas.join('; ')}.`);
      }
      const mapa = await transporte.mapa(dono);
      if (agora.current.dono === dono) setG((x) => (JSON.stringify(x.mapa) === JSON.stringify(mapa) ? x : { ...x, mapa }));
      setSemInternet(false);
    } catch {
      setSemInternet(true); // fica na fila e tenta na próxima volta
    } finally {
      ocupado.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [transporte, ajudanteId]);

  // Ao entrar, quando a carga muda, ao marcar, ao voltar a internet, e de tempo em tempo.
  useEffect(() => {
    void sincronizar();
    const t = window.setInterval(() => document.visibilityState === 'visible' && void sincronizar(), 60_000);
    const ja = () => void sincronizar();
    window.addEventListener('online', ja);
    return () => { window.clearInterval(t); window.removeEventListener('online', ja); };
  }, [sincronizar, carga, g.fila.length, g.dono]);

  const temMapa = !!g.mapa?.caixas.length;
  useEffect(() => {
    if (temMapa && !base) import('./caju.json').then((m) => setBase(m.default as unknown as BaseDoMapa)).catch(() => undefined);
  }, [temMapa, base, semInternet]);

  const hub = useMemo(() => comFila(g.mapa, g.fila), [g.mapa, g.fila]);
  const montado = useMemo(() => (base ? montarMapa(base, hub) : null), [base, hub]);

  return {
    hub, base, montado,
    naFila: g.fila.length,
    semInternet,
    fazer: (regiaoId: string, acao: AcaoDoMapa) =>
      setG((x) => {
        // Desfez antes de enviar: as duas somem, o HUB nem fica sabendo.
        const k = chaveDaAcao(acao);
        const soAqui = acao.tipo === 'tirar' && !ocupado.current && !x.mapa?.minhas.includes(k) && x.fila.some((f) => chaveDaAcao(f.acao) === k);
        return { ...x, fila: soAqui ? x.fila.filter((f) => chaveDaAcao(f.acao) !== k) : [...x.fila, { regiaoId, acao }] };
      }),
    comeco: comeco.dia === dataLocal() ? comeco.por : {},
    comecarPor: (caixa: string, rua: string | null) => {
      const por = { ...(comeco.dia === dataLocal() ? comeco.por : {}) };
      if (rua) por[caixa] = rua;
      else delete por[caixa];
      const novo = { dia: dataLocal(), por };
      gravarJSON(COMECO, novo);
      setComeco(novo);
    },
  };
}
export type MapaDoAjudante = ReturnType<typeof useMapaDoAjudante>;
