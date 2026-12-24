/** Vários de uma vez: escreve ou cola a lista, confere embaixo e guarda tudo. */
import { useMemo, useState } from 'react';
import { type LinhaDoLote, lerLote } from '../domain/lote';
import { Folha, Numero, Traco, plural } from './pecas';

export function Lote({ onde, onFechar, onGuardar }: { onde: string; onFechar: () => void; onGuardar: (l: LinhaDoLote[]) => void }) {
  const [texto, setTexto] = useState('');
  const linhas = useMemo(() => lerLote(texto), [texto]);
  return (
    <Folha titulo={<>Vários de uma vez<small>{onde}</small></>} cheia onFechar={onFechar}>
      <div className="rt-corpo">
        <textarea autoFocus className="rt-campo" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={'Um por linha:\n563 apto 302 Diego\n48 casa 2 Kely\n311 fundos'} aria-label="Pacotes, um por linha" />
        <ul className="rt-sabe">
          {linhas.map((l, i) => <li key={i} className="rt-previa"><Numero n={l.numero} /><span className="rt-quem"><b>{l.nome || 'Morador'}</b>{l.complemento && <span>{l.complemento}</span>}</span></li>)}
        </ul>
      </div>
      <footer className="rt-pe"><button type="button" className="rt-forte" disabled={linhas.length === 0} onClick={() => onGuardar(linhas)}><Traco d="mais" />{linhas.length ? `Guardar ${plural(linhas.length, 'pacote')}` : 'Guardar'}</button></footer>
    </Folha>
  );
}
