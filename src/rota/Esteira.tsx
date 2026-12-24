/** A esteirinha: uma caixinha por pacote. Com muito pacote, cada caixinha passa a valer alguns, e a proporção continua certa. */
import { statusEntregue } from '../domain/ruas';
import type { DeliveryData } from '../types';

const CABEM = 44;

export function Esteira({ pacotes }: { pacotes: DeliveryData[] }) {
  if (pacotes.length === 0) return null;
  const ok = pacotes.filter(statusEntregue).length;
  const volta = pacotes.filter((p) => p.status === 'insucesso').length;
  const n = Math.min(pacotes.length, CABEM);
  // Arredonda para dentro: a esteira só fica toda verde quando não falta nenhum.
  const verdes = ok === pacotes.length ? n : Math.floor((ok / pacotes.length) * n);
  const palhas = volta ? Math.max(1, Math.floor((volta / pacotes.length) * n)) : 0;
  return <div className="rt-correia" aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={i < verdes ? 'ok' : i < verdes + palhas ? 'volta' : ''} />)}</div>;
}
