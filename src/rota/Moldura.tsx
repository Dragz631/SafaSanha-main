/** O que fica parado enquanto a lista anda: em cima a rua e a esteira dela; embaixo, ao alcance do polegar, as telas e o "+". */
import { useEffect, useRef } from 'react';
import { contarPacotes, pacotesDaRua } from '../domain/ruas';
import { chaveTexto } from '../domain/texto';
import type { DeliveryData } from '../types';
import { Esteira } from './Esteira';
import { Traco } from './pecas';
import './rota.css';

export type Aba = 'ruas' | 'resumo' | 'associacao';

export function Topo({ pacotes, rua, ruas, onRua, onTrocarRuas }: { pacotes: DeliveryData[]; rua: string; ruas: string[]; onRua: (r: string) => void; onTrocarRuas: () => void }) {
  const daRua = pacotesDaRua(pacotes, rua);
  const { pendentes, total } = contarPacotes(daRua);
  const tira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    tira.current?.querySelector('[aria-current=true]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
  }, [rua]);
  const lista = ruas.some((r) => chaveTexto(r) === chaveTexto(rua)) ? ruas : [rua, ...ruas];
  return (
    <header className="rt-topo">
      <div>
        <div className="rt-titulo">
          <h1>{rua.replace(/^Rua /, '')}</h1>
          {total > 0 && <p className="rt-falta"><b key={pendentes}>{pendentes}</b>{pendentes === 1 ? 'falta' : 'faltam'} de {total}</p>}
        </div>
        <Esteira pacotes={daRua} />
        <div className="rt-ruas" ref={tira} role="group" aria-label="Suas ruas">
          {lista.map((r) => {
            const c = contarPacotes(pacotesDaRua(pacotes, r));
            return <button key={r} type="button" aria-current={chaveTexto(r) === chaveTexto(rua)} className={c.total > 0 && c.pendentes === 0 ? 'pronta' : ''} onClick={() => onRua(r)}>{r.replace(/^Rua /, '')}{c.total > 0 && <b>{c.pendentes || <Traco d="certo" />}</b>}</button>;
          })}
          <button type="button" onClick={onTrocarRuas}>Trocar ruas</button>
        </div>
      </div>
    </header>
  );
}

export function Barra({ aba, onAba, onGuardar, onPerfil, atencao }: { aba: Aba; onAba: (a: Aba) => void; onGuardar: () => void; onPerfil: () => void; atencao: boolean }) {
  const item = (a: Aba, d: 'rota' | 'resumo' | 'pessoas', nome: string) => <button type="button" aria-current={aba === a ? 'page' : undefined} onClick={() => onAba(a)}><Traco d={d} />{nome}</button>;
  return (
    <nav className="rt-nav" aria-label="Telas">
      <div>
        {item('ruas', 'rota', 'Rota')}
        {item('resumo', 'resumo', 'Resumo')}
        <button type="button" className="mais" onClick={onGuardar} aria-label="Guardar pacote"><Traco d="mais" /></button>
        {item('associacao', 'pessoas', 'Associação')}
        <button type="button" className={atencao ? 'ponto' : ''} onClick={onPerfil}><Traco d="perfil" />Você</button>
      </div>
    </nav>
  );
}
