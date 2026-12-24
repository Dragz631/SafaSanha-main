/** AS RUAS DE HOJE: marca as que vai fazer. Com rota do HUB elas já chegam marcadas. */
import { useState } from 'react';
import { DAILY_STREET_CARDS } from '../data/cajuStreets';
import { contarPacotes, pacotesDaRua } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import type { DeliveryData } from '../types';
import { Folha, Traco } from './pecas';

interface Props {
  ruas: string[];
  pacotes: DeliveryData[];
  /** Ruas que nasceram de caixas do HUB. */
  deCaixa: string[];
  onFechar: () => void;
  onPronto: (ruas: string[]) => void;
}

export function RuasDoDia({ ruas, pacotes, deCaixa, onFechar, onPronto }: Props) {
  const [marcadas, setMarcadas] = useState(ruas);
  const [nova, setNova] = useState('');
  const tem = (r: string) => marcadas.some((m) => chaveTexto(m) === chaveTexto(r));
  const trocar = (r: string) => setMarcadas(tem(r) ? marcadas.filter((m) => chaveTexto(m) !== chaveTexto(r)) : [...marcadas, r]);
  const [todas, setTodas] = useState(() => {
    const m = new Map<string, string>();
    for (const r of [...ruas, ...deCaixa, ...DAILY_STREET_CARDS.filter((c) => c.type !== 'associacao').map((c) => c.streetName)]) if (!m.has(chaveTexto(r))) m.set(chaveTexto(r), r);
    return [...m.values()];
  });
  return (
    <Folha titulo="Ruas de hoje" onFechar={onFechar}>
      <div className="rt-corpo">
        <div className="rt-marcar">
          {todas.map((r) => {
            const { pendentes } = contarPacotes(pacotesDaRua(pacotes, r));
            return <button key={r} type="button" role="checkbox" aria-checked={tem(r)} onClick={() => trocar(r)}><i>{tem(r) && <Traco d="certo" />}</i><span>{r}</span>{pendentes > 0 && <b>{pendentes}</b>}</button>;
          })}
        </div>
        <form
          className="rt-botoes"
          onSubmit={(e) => {
            e.preventDefault();
            const r = nova.trim();
            if (!r) return;
            if (!todas.some((t) => chaveTexto(t) === chaveTexto(r))) setTodas([...todas, r]);
            if (!tem(r)) setMarcadas([...marcadas, r]);
            setNova('');
          }}
        >
          <input type="text" className="rt-campo" value={nova} onChange={(e) => setNova(e.target.value)} placeholder="Outra rua, beco ou travessa" aria-label="Outra rua" />
          <button type="submit" className="rt-fraco">Incluir</button>
        </form>
        <button type="button" className="rt-forte rt-gruda" disabled={marcadas.length === 0} onClick={() => onPronto(todas.filter(tem))}>{marcadas.length === 0 ? 'Marque uma rua' : `Fazer ${marcadas.length === 1 ? 'esta rua' : `estas ${marcadas.length} ruas`}`}</button>
      </div>
    </Folha>
  );
}
