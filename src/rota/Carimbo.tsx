/** O carimbo de "Entregue", com as moedas que a entrega rendeu. */
import { useEffect, useState } from 'react';
import { type Comemoracao, aoComemorar } from '../utils/rewardEffect';
import { Traco } from './pecas';

export function Carimbo() {
  const [c, setC] = useState<(Comemoracao & { n: number }) | null>(null);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    let n = 0;
    const sair = aoComemorar((x) => {
      clearTimeout(t);
      setC({ ...x, n: ++n });
      t = setTimeout(() => setC(null), 1900);
    });
    return () => {
      clearTimeout(t);
      sair();
    };
  }, []);
  if (!c) return null;
  return <div className="rt-carimbo" key={c.n} role="status"><Traco d="certo" /><span><b>Entregue</b><span>{c.quem || 'Morador'}</span></span><em>+{c.moedas}</em></div>;
}
