/** O que o Street sabe desta rua, para apagar o que ficou errado. Entregas já feitas não mudam. */
import { useMemo, useState } from 'react';
import { destinosDasRuas, entradasDoDestino, esquecerDestino, esquecerPessoa } from '../domain/memoria';
import { chaveTexto } from '../domain/texto';
import { useMemoria } from '../state/MemoriaContext';
import { Folha, Numero, Traco } from './pecas';

export function Casas({ rua, chaves, onFechar }: { rua: string; chaves: string[]; onFechar: () => void }) {
  const { memoria, atualizar } = useMemoria();
  const [busca, setBusca] = useState('');
  const casas = useMemo(() => {
    const q = chaveTexto(busca);
    return destinosDasRuas(memoria, chaves).filter((d) => !q || [d.numeroNome, d.ruaNome, d.contextoNome, ...entradasDoDestino(d).flatMap((e) => [e.nome, e.unidadeRotulo])].some((t) => chaveTexto(t).includes(q)));
  }, [memoria, chaves, busca]);
  return (
    <Folha titulo={<>Casas salvas<small>{rua}</small></>} cheia onFechar={onFechar}>
      <div className="rt-corpo">
        <input type="search" className="rt-campo" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Número ou nome" aria-label="Buscar casa salva" />
        {casas.length === 0 && <p>{busca ? `Nada com “${busca}”.` : 'Nenhuma casa salva nesta rua ainda.'}</p>}
        <ul className="rt-paradas">
          {casas.map((d) => (
            <li key={d.id} className="rt-casa">
              <div><Numero n={d.numeroNome} /><b>{d.contextoNome ?? (chaves.length > 1 ? d.ruaNome : '')}</b><button type="button" onClick={() => window.confirm(`Esquecer o nº ${d.numeroNome} e tudo o que se sabe dele?`) && atualizar((m) => esquecerDestino(m, d.id))}>Esquecer</button></div>
              {entradasDoDestino(d).filter((e) => e.nome).map((e) => (
                <div key={e.chave}><span>{[e.nome, e.unidadeRotulo].filter(Boolean).join(', ')}</span><button type="button" aria-label={`Esquecer ${e.nome}`} onClick={() => window.confirm(`Esquecer ${e.nome} neste endereço?`) && atualizar((m) => esquecerPessoa(m, d.id, e.unidadeChave, e.pessoaChave!))}><Traco d="x" /></button></div>
              ))}
            </li>
          ))}
        </ul>
      </div>
    </Folha>
  );
}
