/** FECHAR O DIA: o entregue vai para o histórico; o que sobrou fica para amanhã ou volta para o galpão. */
import { useState } from 'react';
import { statusEntregue } from '../domain/ruas';
import type { DeliveryData } from '../types';
import { closeCurrentDeliveryDay } from '../utils/historyHelper';
import { Folha, Traco, plural } from './pecas';

export function FecharDia({ pacotes, aCaminho, onFechar, onFechado }: { pacotes: DeliveryData[]; /** Etiquetas que o HUB ainda não recebeu: fechar agora perderia a baixa delas. */ aCaminho: number; onFechar: () => void; onFechado: (r: { amanha: DeliveryData[]; entregues: number; sobraram: number }) => void }) {
  const [amanha, setAmanha] = useState(true);
  const [erro, setErro] = useState(false);
  const entregues = pacotes.filter(statusEntregue).length;
  const sobra = pacotes.length - entregues;
  const fechar = () => {
    const r = closeCurrentDeliveryDay({ deliveries: pacotes, rolloverNonDeliveredToNextDay: amanha });
    if (!r.historicoSalvo) return setErro(true);
    onFechado({ amanha: r.nextDayDeliveries, entregues: r.totalDelivered, sobraram: r.totalRolledOver });
  };
  return (
    <Folha titulo="Fechar o dia" onFechar={onFechar}>
      <div className="rt-corpo">
        <p>{entregues > 0 ? `${plural(entregues, 'entregue')} ${entregues === 1 ? 'vai' : 'vão'} para o histórico, com a hora e quem recebeu.` : 'Nenhuma entrega hoje para guardar no histórico.'}</p>
        {sobra > 0 && (
          <div className="rt-escolha" role="radiogroup" aria-label="O que fazer com o que sobrou">
            <p><b>{sobra === 1 ? 'Sobrou 1 pacote.' : `Sobraram ${sobra} pacotes.`}</b> Onde {sobra === 1 ? 'ele fica' : 'eles ficam'}?</p>
            <button type="button" role="radio" aria-checked={amanha} onClick={() => setAmanha(true)}><i /><span><b>Comigo, para amanhã</b><span>Continua na sua lista e a tentativa de hoje fica registrada.</span></span></button>
            <button type="button" role="radio" aria-checked={!amanha} onClick={() => setAmanha(false)}><i /><span><b>Volta para o galpão</b><span>Sai da sua lista.</span></span></button>
          </div>
        )}
        {erro && <p role="alert" className="rt-aviso" style={{ margin: 0 }}>O celular está sem espaço e não guardou o histórico. Nada foi apagado. Libere espaço e tente de novo.</p>}
        {aCaminho > 0 && <p role="status" className="rt-aviso" style={{ margin: 0 }}>{aCaminho === 1 ? 'Uma etiqueta ainda está' : `${aCaminho} etiquetas ainda estão`} indo para o HUB. Assim que chegar, o botão libera. Precisa de internet.</p>}
        <button type="button" className="rt-forte" onClick={fechar} disabled={pacotes.length === 0 || aCaminho > 0}><Traco d="certo" />Fechar o dia</button>
      </div>
    </Folha>
  );
}
