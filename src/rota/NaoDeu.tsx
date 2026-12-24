/** O que não deu para entregar hoje, com o motivo e o caminho para tentar de novo. */
import { reabrirPacote } from '../domain/entrega';
import { ruaRealDoPacote } from '../domain/ruas';
import type { DeliveryData } from '../types';
import { Folha, Numero } from './pecas';

export function NaoDeu({ pacotes, onFechar, onRua, onMudar }: { pacotes: DeliveryData[]; onFechar: () => void; onRua: (rua: string) => void; onMudar: (d: DeliveryData) => void }) {
  return (
    <Folha titulo="Não deu" onFechar={onFechar}>
      <div className="rt-corpo">
        <ul className="rt-paradas">
          {pacotes.map((p) => (
            <li key={p.id_entrega} className="rt-casa rt-voltou">
              <div><Numero n={p.numero_casa || 'S/N'} /><span className="rt-quem"><b>{p.nome_destinatario || 'Morador'}</b><span>{ruaRealDoPacote(p)}</span></span><button type="button" onClick={() => { onMudar(reabrirPacote(p, new Date().toISOString())); onRua(p.rua_operacional || (p.sub_rua_manilha ? 'Manilha' : p.endereco_rua || '')); }}>Tentar de novo</button></div>
              <div><span>{p.motivo_insucesso || 'Sem motivo'}</span></div>
            </li>
          ))}
        </ul>
      </div>
    </Folha>
  );
}
