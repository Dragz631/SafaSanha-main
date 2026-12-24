/** Corrigir um pacote que veio ou foi digitado errado. */
import { useState } from 'react';
import type { DeliveryData } from '../types';
import { Folha } from './pecas';

export interface Correcao {
  numero: string;
  complemento: string;
  nome: string;
  codigo: string;
}

export function Corrigir({ p, onFechar, onSalvar }: { p: DeliveryData; onFechar: () => void; onSalvar: (c: Correcao) => void }) {
  const [c, setC] = useState<Correcao>({ numero: p.numero_casa || p.endereco_numero || '', complemento: p.complemento || p.endereco_complemento || '', nome: p.nome_destinatario || '', codigo: p.codigo_pacote || '' });
  const campo = (k: keyof Correcao, nome: string, modo?: 'numeric') => <label className="rt-rotulo">{nome}<input type="text" inputMode={modo} className="rt-campo" value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} /></label>;
  return (
    <Folha titulo={<>Corrigir<small>{p.endereco_rua}</small></>} onFechar={onFechar}>
      <form className="rt-corpo" onSubmit={(e) => { e.preventDefault(); onSalvar({ ...c, numero: c.numero.trim() || 'S/N', codigo: c.codigo.trim() || p.codigo_pacote }); }}>
        {campo('numero', 'Número', 'numeric')}
        {campo('complemento', 'Complemento')}
        {campo('nome', 'Nome')}
        {!p.hub && campo('codigo', 'Código')}
        <button type="submit" className="rt-forte">Salvar</button>
      </form>
    </Folha>
  );
}
